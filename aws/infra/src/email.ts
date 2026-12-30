import { Stack } from 'aws-cdk-lib';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as ses from 'aws-cdk-lib/aws-ses';
import { Construct } from 'constructs';

import type { AppDomain } from './domain';
import { DEMO } from './settings';

/**
 * Real email through Amazon SES (toreview §311), from the app's own subdomain. Its Route 53 zone is
 * ours, so the DKIM, SPF and bounce records are written here, while nextkin.ai's DNS and its email
 * forwarding at Namecheap stay as they are.
 */
export class Email extends Construct {
  readonly from: string;
  readonly configurationSet: ses.ConfigurationSet;

  constructor(scope: Construct, id: string, domain: AppDomain) {
    super(scope, id);
    this.from = `NextKin <no-reply@${domain.name}>`;
    this.configurationSet = new ses.ConfigurationSet(this, 'Set', {
      configurationSetName: DEMO.secretPrefix,
      reputationMetrics: true,
      tlsPolicy: ses.ConfigurationSetTlsPolicy.REQUIRE,
      suppressionReasons: ses.SuppressionReasons.BOUNCES_AND_COMPLAINTS,
    });
    new ses.EmailIdentity(this, 'Identity', {
      identity: ses.Identity.publicHostedZone(domain.zone),
      configurationSet: this.configurationSet,
      mailFromDomain: `mail.${domain.name}`,
    });
  }

  /** Only as our own sender. In the sandbox SES also checks the recipient's identity, so all ours. */
  grantSend(role: iam.IRole): void {
    const { region, account } = Stack.of(this);
    role.addToPrincipalPolicy(
      new iam.PolicyStatement({
        actions: ['ses:SendEmail'],
        resources: ['identity/*', `configuration-set/${DEMO.secretPrefix}`].map(
          (name) => `arn:aws:ses:${region}:${account}:${name}`,
        ),
        conditions: { StringLike: { 'ses:FromAddress': `*@${this.from.replace(/^.*@|>$/g, '')}` } },
      }),
    );
  }
}
