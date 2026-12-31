import { CfnCondition, CfnParameter, Duration, Fn } from 'aws-cdk-lib';
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import * as actions from 'aws-cdk-lib/aws-cloudwatch-actions';
import * as elbv2 from 'aws-cdk-lib/aws-elasticloadbalancingv2';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as sns from 'aws-cdk-lib/aws-sns';
import { Construct } from 'constructs';

import type { Data } from './data';
import type { Services } from './services';
import { DEMO } from './settings';

export interface AlarmsProps {
  data: Data;
  services: Services;
  alb: elbv2.ApplicationLoadBalancer;
  webTargets: elbv2.ApplicationTargetGroup;
}

const NAMESPACE = 'NextKin/Demo';
const FIVE_MINUTES = Duration.minutes(5);

/**
 * Emails when something is down (owner, 2026-12-30; toreview §309). The OpenRouter key expired and
 * nobody knew until an upload failed two days later: every server was healthy, so only the logs
 * could tell.
 */
export class Alarms extends Construct {
  constructor(scope: Construct, id: string, props: AlarmsProps) {
    super(scope, id);
    const { data, services, alb, webTargets } = props;

    const topic = new sns.Topic(this, 'Topic', { topicName: `${DEMO.secretPrefix}-alarms` });
    // A parameter, not cdk.json: the address stays out of the repository, and CloudFormation
    // remembers it, so a deploy that does not name it keeps the subscription.
    const email = new CfnParameter(this, 'AlarmEmail', {
      type: 'String',
      default: '',
      description: 'Where alarms are emailed. Empty: nobody is told.',
    });
    email.overrideLogicalId('AlarmEmail');
    const subscription = new sns.CfnSubscription(this, 'Email', {
      topicArn: topic.topicArn,
      protocol: 'email',
      endpoint: email.valueAsString,
    });
    subscription.cfnOptions.condition = new CfnCondition(this, 'HasEmail', {
      expression: Fn.conditionNot(Fn.conditionEquals(email.valueAsString, '')),
    });

    const alarm = (
      name: string,
      description: string,
      metric: cloudwatch.IMetric,
      threshold: number,
      extra: Partial<cloudwatch.AlarmProps> = {},
    ) => {
      const created = new cloudwatch.Alarm(this, name, {
        alarmName: `${DEMO.secretPrefix}-${name}`,
        alarmDescription: description,
        metric,
        threshold,
        evaluationPeriods: 1,
        comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
        treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
        ...extra,
      });
      created.addAlarmAction(new actions.SnsAction(topic));
      created.addOkAction(new actions.SnsAction(topic));
    };

    // Down: no healthy target, or no task reporting its CPU. Silence is the symptom, so it counts.
    const down: Partial<cloudwatch.AlarmProps> = {
      comparisonOperator: cloudwatch.ComparisonOperator.LESS_THAN_THRESHOLD,
      treatMissingData: cloudwatch.TreatMissingData.BREACHING,
    };
    alarm(
      'web-down',
      'No healthy web server: the app and the API are down.',
      webTargets.metrics.healthyHostCount({ period: Duration.minutes(1), statistic: 'Minimum' }),
      1,
      { ...down, evaluationPeriods: 3 },
    );
    // Ten minutes, because a Spot interruption replaces the worker by itself in a few.
    alarm(
      'worker-down',
      'The worker is not running: resumes are not read and nothing is generated.',
      services.worker.metricCpuUtilization({ period: FIVE_MINUTES, statistic: 'SampleCount' }),
      1,
      { ...down, evaluationPeriods: 2 },
    );

    // What the app leans on (toreview §322). The scanner and Spot replacements take a few minutes to start.
    const behind: Record<keyof Services['behind'], string> = {
      support: 'The cache is not running: nobody can sign in or stay signed in.',
      clamav: 'The virus scanner is not running: uploads wait and are not read.',
      latex: 'The typesetter is not running: resumes download in the plainer layout.',
      links: 'The link reader is not running: job links are refused.',
    };
    for (const [name, description] of Object.entries(behind)) {
      alarm(
        `${name}-down`,
        description,
        services.behind[name as keyof Services['behind']].metricCpuUtilization({ period: FIVE_MINUTES, statistic: 'SampleCount' }),
        1,
        { ...down, evaluationPeriods: name === 'support' ? 1 : 3 },
      );
    }

    alarm(
      'server-errors',
      'The API answered at least 5 requests with a 5xx in 5 minutes.',
      webTargets.metrics.httpCodeTarget(elbv2.HttpCodeTarget.TARGET_5XX_COUNT, { period: FIVE_MINUTES, statistic: 'Sum' }),
      5,
    );
    alarm(
      'gateway-errors',
      'The load balancer could not reach web for at least 5 requests in 5 minutes.',
      alb.metrics.httpCodeElb(elbv2.HttpCodeElb.ELB_5XX_COUNT, { period: FIVE_MINUTES, statistic: 'Sum' }),
      5,
    );

    for (const [index, name] of DEMO.queues.entries()) {
      // data.queues holds each queue followed by its dead-letter queue.
      const dlq = data.queues[index * 2 + 1]!;
      alarm(
        `${name}-dlq`,
        `A ${name} job failed every retry and is waiting in its dead-letter queue.`,
        dlq.metricApproximateNumberOfMessagesVisible({ period: FIVE_MINUTES, statistic: 'Maximum' }),
        1,
      );
      alarm(
        `${name}-waiting`,
        `A ${name} job has waited 15 minutes: the worker is stuck or cannot keep up.`,
        data.queues[index * 2]!.metricApproximateAgeOfOldestMessage({ period: FIVE_MINUTES, statistic: 'Maximum' }),
        15 * 60,
      );
    }

    alarm(
      'database-busy',
      'The database has run at 90% or more of its maximum capacity for 15 minutes.',
      data.db.metricACUUtilization({ period: FIVE_MINUTES, statistic: 'Average' }),
      90,
      { evaluationPeriods: 3 },
    );

    // Amazon reviews an account at 5% bounces or 0.1% complaints, and can stop its sending.
    const reputation = (metricName: string) =>
      new cloudwatch.Metric({ namespace: 'AWS/SES', metricName, period: Duration.hours(1), statistic: 'Average' });
    alarm(
      'email-bounces',
      'At least 4% of our emails bounce. Amazon reviews the account at 5%.',
      reputation('Reputation.BounceRate'),
      0.04,
    );
    alarm(
      'email-complaints',
      'At least 0.08% of our emails are marked as spam. Amazon reviews the account at 0.1%.',
      reputation('Reputation.ComplaintRate'),
      0.0008,
    );

    const logAlarm = (name: string, description: string, pattern: logs.IFilterPattern) => {
      // Web and the worker both call the AI, and write to one metric.
      for (const [service, logGroup] of Object.entries(services.logGroups)) {
        new logs.MetricFilter(this, `${name}-${service}`, {
          logGroup,
          filterPattern: pattern,
          metricNamespace: NAMESPACE,
          metricName: name,
          metricValue: '1',
        });
      }
      const metric = new cloudwatch.Metric({
        namespace: NAMESPACE,
        metricName: name,
        period: FIVE_MINUTES,
        statistic: 'Sum',
      });
      alarm(name, description, metric, 1);
    };
    logAlarm(
      'ai-refused',
      'The AI provider refused our key: expired, revoked or out of credit. AI is down for everyone. See aws/infra/README.md, Alarms.',
      logs.FilterPattern.all(
        logs.FilterPattern.stringValue('$.event', '=', 'ai.failover'),
        logs.FilterPattern.any(
          logs.FilterPattern.stringValue('$.failure', '=', 'auth'),
          // Out of credit is a 402, which the server logs as a general error (ai/providers/messages.ts).
          logs.FilterPattern.stringValue('$.reason', '=', 'The provider answered 402.'),
        ),
      ),
    );
    logAlarm(
      'email-failed',
      'An email was refused before it was sent (a support message or a cancellation). See aws/infra/README.md, Email.',
      logs.FilterPattern.any(
        logs.FilterPattern.stringValue('$.event', '=', 'support.email_failed'),
        logs.FilterPattern.stringValue('$.event', '=', 'billing.cancel_email_failed'),
      ),
    );
    logAlarm(
      'ai-limit-reached',
      'The daily AI limit (AI_DAILY_CAP_USD) is used up: AI is off for everyone until tomorrow.',
      logs.FilterPattern.stringValue('$.event', '=', 'ai.capped'),
    );
    logAlarm(
      'ai-limit-near',
      'Today’s shared AI spend passed 80% of the daily limit (AI_DAILY_CAP_USD). At 100% AI stops for everyone.',
      logs.FilterPattern.stringValue('$.event', '=', 'ai.spend_80'),
    );
    logAlarm(
      'billing-event-failed',
      'A payment event from Stripe could not be applied: someone may have paid without getting Pro.',
      logs.FilterPattern.stringValue('$.event', '=', 'billing.webhook_failed'),
    );
    logAlarm(
      'purge-failed',
      'A deleted account, expired archive or trashed resume was not deleted. It is tried again daily; the policy promises 30 days.',
      logs.FilterPattern.stringValue('$.event', '=', 'privacy.purge_failed'),
    );
  }
}
