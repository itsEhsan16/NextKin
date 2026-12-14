import { describe, expect, it } from 'vitest';

import { looksLikeAResume } from '../src/services/resumeLike';

const RESUME = `VINOD KUMAR AMBALA
Senior Java Full Stack Developer
Hyderabad, India | +91 98765 43210 | vinod.k@example.com | LinkedIn

Professional Summary
Java full stack developer with nine years building Spring Boot services and React front ends.

Technical Skills
Java, Spring Boot, Kafka, Hazelcast, React, Angular, PostgreSQL, Cassandra

Work Experience
Apple, Senior Java Developer                          Jan 2021 - Present
- Built Kafka-based messaging for SOX-compliant controls.
Infosys, Java Developer                               Jun 2016 - Dec 2020
- Delivered REST APIs in Spring Boot.

Education
B.Tech, JNTU Hyderabad                                2012 - 2016
`;

const JD = `Senior Java Full Stack Developer
Acme Payments · Austin, TX · Hybrid
Contact: talent@acme.example · (512) 555-0134

About the role
We are looking for a senior engineer to build our payment services.

Responsibilities
- Design Spring Boot services on Kafka.
- Own React front ends.

Requirements
- 7+ years of Java (2016 - 2023 experience at a fintech is a plus).
- Education: BS in Computer Science.

Skills
Java, Spring Boot, Kafka, React

Benefits
Health, 401(k), equity. Apply now.
`;

describe('looksLikeAResume', () => {
  it('flags a resume: contact at the top, resume headings, date ranges, no posting phrasing', () => {
    expect(looksLikeAResume(RESUME)).toBe(true);
  });

  it('never flags a job description, even one with an email, an Education line and dates', () => {
    expect(looksLikeAResume(JD)).toBe(false);
  });

  it('needs contact details near the top', () => {
    expect(looksLikeAResume(RESUME.replace(/\+91 98765 43210 \| vinod\.k@example\.com/, 'Open to relocate'))).toBe(false);
  });

  it('needs more than one date range', () => {
    expect(looksLikeAResume(RESUME.replace(/\s+Jun 2016 - Dec 2020/, '').replace(/\s+2012 - 2016/, ''))).toBe(false);
  });
});
