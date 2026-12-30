import { Duration } from 'aws-cdk-lib';
import * as acm from 'aws-cdk-lib/aws-certificatemanager';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import * as ecs from 'aws-cdk-lib/aws-ecs';
import * as elbv2 from 'aws-cdk-lib/aws-elasticloadbalancingv2';
import { Construct } from 'constructs';

import type { Data } from './data';
import type { AppDomain } from './domain';
import type { Network } from './network';

const VERIFY_HEADER = 'X-Origin-Verify';

/**
 * The front door (toreview §133). CloudFront's default *.cloudfront.net domain gives HTTPS without
 * our own domain; the load balancer answers 403 unless CloudFront's secret header is present.
 * CloudFront to the load balancer is plain HTTP until nextkin.ai has a certificate. With the app's
 * own domain live (toreview §165), the distribution answers at that name too, and it becomes the
 * app's origin; the cloudfront.net address keeps working beside it.
 *
 * Route classes follow aws/architecture.md: nothing private is cached, and compression is off for
 * the app because it would buffer the SSE progress and assistant streams.
 */
export class Edge extends Construct {
  readonly alb: elbv2.ApplicationLoadBalancer;
  readonly listener: elbv2.ApplicationListener;
  readonly distribution: cloudfront.Distribution;
  /** The app's origin and the API's public URL: the own domain when live, else the default. */
  readonly appOrigin: string;
  /** https://<id>.cloudfront.net, which keeps answering after the switch. */
  readonly defaultOrigin: string;

  constructor(scope: Construct, id: string, network: Network, data: Data, domain?: AppDomain) {
    super(scope, id);

    this.alb = new elbv2.ApplicationLoadBalancer(this, 'Alb', {
      vpc: network.vpc,
      internetFacing: true,
      vpcSubnets: { subnetType: ec2.SubnetType.PUBLIC },
      securityGroup: network.albSg,
      // Long-lived SSE connections (generation progress, the assistant).
      idleTimeout: Duration.seconds(120),
      dropInvalidHeaderFields: true,
    });
    this.listener = this.alb.addListener('Http', {
      port: 80,
      // `open: false` keeps the security group as Network wrote it: CloudFront only.
      open: false,
      defaultAction: elbv2.ListenerAction.fixedResponse(403, {
        contentType: 'text/plain',
        messageBody: 'Forbidden',
      }),
    });

    const origin = new origins.HttpOrigin(this.alb.loadBalancerDnsName, {
      protocolPolicy: cloudfront.OriginProtocolPolicy.HTTP_ONLY,
      readTimeout: Duration.seconds(60),
      keepaliveTimeout: Duration.seconds(60),
      customHeaders: { [VERIFY_HEADER]: data.originVerify.secretValue.unsafeUnwrap() },
    });

    const own = domain?.certificate
      ? {
          domainNames: [domain.name, ...domain.extraNames],
          certificate: domain.certificate,
          minimumProtocolVersion: cloudfront.SecurityPolicyProtocol.TLS_V1_2_2021,
        }
      : {};
    this.distribution = new cloudfront.Distribution(this, 'Cdn', {
      comment: 'NextKin demo',
      ...own,
      priceClass: cloudfront.PriceClass.PRICE_CLASS_100,
      httpVersion: cloudfront.HttpVersion.HTTP2_AND_3,
      defaultBehavior: {
        origin,
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        allowedMethods: cloudfront.AllowedMethods.ALLOW_ALL,
        cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED,
        // Cookies, query strings, every header, plus CloudFront-Viewer-Address for the client IP.
        originRequestPolicy: cloudfront.OriginRequestPolicy.ALL_VIEWER_AND_CLOUDFRONT_2022,
        compress: false,
      },
      additionalBehaviors: {
        // Content-hashed filenames: safe to cache for good.
        '/_next/static/*': {
          origin,
          viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
          cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
          compress: true,
        },
      },
    });
    this.origin = origin;
    this.defaultOrigin = `https://${this.distribution.distributionDomainName}`;
    this.appOrigin = domain?.certificate ? `https://${domain.name}` : this.defaultOrigin;
    if (domain?.certificate) domain.pointAt(this.distribution);
  }

  private readonly origin: origins.HttpOrigin;

  /**
   * The marketing site's front door (owner, 2026-11-21): nextkin.ai and www.nextkin.ai on a second
   * distribution with the same origin and the same route classes, so the app's distribution and
   * its certificate stay untouched. The web proxy (LANDING_HOST) serves the landing page at `/`
   * there and moves app paths to the app host. nextkin.ai's DNS stays at Namecheap, so the
   * certificate is requested and validated outside the stack and only its ARN comes in here; the
   * apex and www records point at this distribution's domain by hand (aws/infra/README.md).
   */
  addLanding(names: readonly string[], certificateArn: string): cloudfront.Distribution {
    const certificate = acm.Certificate.fromCertificateArn(this, 'LandingCertificate', certificateArn);
    return new cloudfront.Distribution(this, 'LandingCdn', {
      comment: 'NextKin landing (nextkin.ai)',
      domainNames: [...names],
      certificate,
      minimumProtocolVersion: cloudfront.SecurityPolicyProtocol.TLS_V1_2_2021,
      priceClass: cloudfront.PriceClass.PRICE_CLASS_100,
      httpVersion: cloudfront.HttpVersion.HTTP2_AND_3,
      defaultBehavior: {
        origin: this.origin,
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        allowedMethods: cloudfront.AllowedMethods.ALLOW_ALL,
        cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED,
        originRequestPolicy: cloudfront.OriginRequestPolicy.ALL_VIEWER_AND_CLOUDFRONT_2022,
        compress: false,
      },
      additionalBehaviors: {
        '/_next/static/*': {
          origin: this.origin,
          viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
          cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
          compress: true,
        },
      },
    });
  }

  /** Sends CloudFront's requests (and only those) to the web service. */
  routeTo(web: ecs.FargateService, data: Data): elbv2.ApplicationTargetGroup {
    return this.listener.addTargets('Web', {
      priority: 1,
      conditions: [
        elbv2.ListenerCondition.httpHeader(VERIFY_HEADER, [
          data.originVerify.secretValue.unsafeUnwrap(),
        ]),
      ],
      port: 3000,
      protocol: elbv2.ApplicationProtocol.HTTP,
      targets: [web],
      deregistrationDelay: Duration.seconds(30),
      healthCheck: {
        // Liveness only. /health/deep would drain every task when a dependency blips (R-08).
        path: '/api/v1/health',
        healthyHttpCodes: '200',
        interval: Duration.seconds(15),
      },
    });
  }
}
