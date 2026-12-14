import type { CategoryRule } from './rules';

/**
 * The seed categories: the first three as migration 0058 inserts them (toreview §287, §288), the
 * other ten as 0063 does (owner's role list, toreview §291). The fetch run reads categories from
 * the database; these copies serve the test script (`pnpm eval:boards`) and the unit tests. Change
 * both together.
 */

const ENGINEERING = ['engineer', 'engineering', 'developer', 'programmer', 'swe', 'sde'];
const FULL_STACK = ['full stack', 'fullstack'];
const NOT_BUILDERS = [
  'manager', 'director', 'recruiter', 'recruiting', 'sales', 'designer', 'head of', 'vp', 'vice president', 'account executive',
  'marketing', 'product owner', 'scrum master', 'evangelist', 'advocate', 'chip', 'silicon', 'asic', 'rtl', 'fpga', 'hardware',
];
const NOT_LEADERS = ['manager', 'director', 'recruiter', 'recruiting', 'sales', 'designer', 'head of', 'vp', 'vice president', 'account executive', 'marketing'];
const FRONTEND_SKILLS = ['react', 'angular', 'vue', 'nextjs', 'svelte'];
const LEADERS = ['manager', 'director', 'head of', 'vp', 'vice president', 'chief', 'recruiter', 'recruiting', 'sales', 'account executive', 'marketing'];
const HARDWARE = ['chip', 'silicon', 'asic', 'rtl', 'fpga', 'hardware'];

/**
 * The broad category generic software titles land in ("Software Engineer II"). A job here and in no
 * narrower category still goes to the AI sort, which may add full stack or frontend (toreview §291).
 */
export const BROAD_CATEGORY = 'software-engineer';

export const SEED_CATEGORIES: readonly { slug: string; label: string; rules: CategoryRule[] }[] = [
  { slug: 'full-stack', label: 'Full stack', rules: [{ titleGroups: [FULL_STACK, ENGINEERING], titleNone: NOT_BUILDERS }] },
  {
    slug: 'java-full-stack',
    label: 'Java full stack',
    rules: [
      { titleGroups: [FULL_STACK, ['java', 'spring', 'j2ee']], titleNone: NOT_LEADERS },
      { titleGroups: [FULL_STACK, ENGINEERING], titleNone: NOT_LEADERS, skillGroups: [['java', 'spring-boot', 'spring', 'j2ee', 'hibernate'], FRONTEND_SKILLS] },
    ],
  },
  {
    slug: 'frontend',
    label: 'Frontend',
    rules: [
      {
        titleGroups: [['front end', 'frontend', 'ui engineer', 'ui developer', 'web engineer', 'web developer', 'react', 'angular', 'vue'], ENGINEERING],
        titleNone: NOT_BUILDERS,
      },
      {
        titleGroups: [['software engineer', 'software developer']],
        titleNone: ['manager', 'director', 'backend', 'back end', 'infrastructure', 'data', 'machine learning', 'ml', 'security', 'mobile', 'ios', 'android', 'embedded', 'firmware'],
        descriptionLeadAny: ['front end', 'frontend'],
        skillGroups: [FRONTEND_SKILLS],
      },
    ],
  },
  {
    slug: 'ai-ml-engineer',
    label: 'AI / ML engineer',
    rules: [
      {
        titleGroups: [
          ['machine learning', 'ml', 'ai', 'artificial intelligence', 'deep learning', 'llm', 'nlp', 'computer vision', 'genai', 'generative ai', 'mlops', 'applied scientist', 'research engineer'],
          [...ENGINEERING, 'scientist', 'researcher', 'mlops'],
        ],
        titleNone: [...LEADERS, ...HARDWARE, 'solutions', 'support', 'policy', 'counsel', 'trainer', 'tutor', 'annotator'],
      },
    ],
  },
  {
    slug: 'cloud-architect',
    label: 'Cloud / solutions architect',
    rules: [
      { titleGroups: [['cloud', 'solutions', 'solution', 'enterprise', 'aws', 'azure', 'gcp', 'infrastructure', 'platform'], ['architect']], titleNone: LEADERS },
      { titleGroups: [['cloud engineer', 'cloud architect', 'cloud solutions engineer', 'cloud consultant']], titleNone: [...LEADERS, 'security', 'support'] },
    ],
  },
  {
    slug: 'cybersecurity',
    label: 'Cybersecurity',
    rules: [
      {
        titleGroups: [
          ['security', 'cybersecurity', 'cyber security', 'infosec', 'appsec', 'detection', 'incident response', 'threat', 'penetration', 'pentest', 'red team', 'soc', 'vulnerability', 'malware'],
          ['engineer', 'engineering', 'analyst', 'specialist', 'researcher', 'architect', 'hunter', 'tester', 'consultant'],
        ],
        titleNone: [...LEADERS, 'physical security', 'fraud', 'guard', 'officer'],
      },
    ],
  },
  {
    slug: 'data-scientist',
    label: 'Data scientist',
    rules: [{ titleGroups: [['data scientist', 'data science', 'decision scientist', 'research scientist', 'applied scientist', 'quantitative researcher']], titleNone: LEADERS }],
  },
  {
    slug: 'data-engineer',
    label: 'Data engineer',
    rules: [
      {
        titleGroups: [['data', 'big data', 'analytics', 'etl', 'data platform', 'data infrastructure', 'data warehouse', 'spark'], ENGINEERING],
        titleNone: [...LEADERS, ...HARDWARE, 'scientist', 'analyst', 'solutions', 'support', 'center', 'centre', 'facilities', 'entry'],
      },
    ],
  },
  {
    slug: BROAD_CATEGORY,
    label: 'Software engineer',
    rules: [
      {
        titleGroups: [
          ['software', 'backend', 'back end', 'full stack', 'fullstack', 'product engineer', 'member of technical staff', 'mts', 'swe', 'sde', 'programmer', 'application developer', 'applications developer'],
          [...ENGINEERING, 'member of technical staff', 'mts'],
        ],
        titleNone: [...NOT_BUILDERS, 'support', 'solutions', 'in test', 'sdet', 'qa', 'quality', 'customer', 'implementation'],
      },
    ],
  },
  {
    slug: 'devops-platform',
    label: 'DevOps / platform engineer',
    rules: [
      {
        titleGroups: [
          ['devops', 'dev ops', 'platform', 'site reliability', 'sre', 'infrastructure', 'reliability', 'build engineer', 'release engineer', 'ci cd', 'kubernetes', 'production engineer', 'cloud infrastructure'],
          ENGINEERING,
        ],
        titleNone: [...NOT_BUILDERS, 'support', 'solutions', 'data platform', 'data infrastructure'],
      },
    ],
  },
  {
    slug: 'technical-product-manager',
    label: 'AI / technical product manager',
    rules: [{ titleGroups: [['product manager', 'product management', 'product owner', 'product lead']], titleNone: ['marketing', 'sales', 'recruiter', 'recruiting', 'designer', 'director', 'head of', 'vp', 'vice president', 'chief'] }],
  },
  {
    slug: 'data-analyst',
    label: 'Data analyst',
    rules: [
      {
        titleGroups: [['data', 'analytics', 'business intelligence', 'bi', 'reporting', 'insights', 'product', 'business', 'marketing'], ['analyst']],
        titleNone: ['security', 'soc', 'threat', 'manager', 'director', 'financial', 'credit', 'legal', 'risk', 'recruiter', 'recruiting', 'people', 'hr'],
      },
      { titleGroups: [['business intelligence', 'bi developer', 'bi engineer', 'tableau developer', 'power bi']], titleNone: LEADERS },
    ],
  },
  {
    slug: 'ui-ux-designer',
    label: 'UI / UX designer',
    rules: [
      {
        titleGroups: [
          ['ux', 'ui', 'user experience', 'user interface', 'product designer', 'product design', 'interaction', 'visual designer', 'design systems', 'web designer', 'ux researcher', 'user researcher'],
          ['designer', 'design', 'researcher'],
        ],
        titleNone: ['engineer', 'engineering', 'developer', 'manager', 'director', 'head of', 'vp', 'recruiter', 'recruiting', 'sales'],
      },
    ],
  },
];
