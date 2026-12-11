import { describe, expect, it } from 'vitest';

import { INDIA_CITIES } from '../src/models/indiaCities';
import { SKILL_CATALOG, searchSkills } from '../src/models/skillCatalog';
import { SKILL_SUGGESTIONS } from '../src/models/suggestions';

describe('skill catalog', () => {
  it('lists each skill once, whatever the casing', () => {
    const names = SKILL_CATALOG.map((skill) => skill.name.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
    expect(names.length).toBeGreaterThan(300);
  });

  it('covers every skill the chip editors already suggest', () => {
    const names = new Set(SKILL_CATALOG.map((skill) => skill.name.toLowerCase()));
    const missing = SKILL_SUGGESTIONS.filter((skill) => !names.has(skill.toLowerCase()));
    expect(missing).toEqual([]);
  });

  it('offers nothing until something is typed', () => {
    expect(searchSkills('')).toEqual([]);
    expect(searchSkills('   ')).toEqual([]);
  });

  it('puts names that start with the text first, exact matches before all', () => {
    expect(searchSkills('react')[0]).toBe('React');
    expect(searchSkills('react')).toContain('React Native');
    expect(searchSkills('java')[0]).toBe('Java');
    expect(searchSkills('java')).toContain('JavaScript');
  });

  it('finds a skill by another spelling', () => {
    expect(searchSkills('k8s')).toEqual(['Kubernetes']);
    expect(searchSkills('postgres')[0]).toBe('PostgreSQL');
    expect(searchSkills('photoshop')[0]).toBe('Adobe Photoshop');
  });

  it('skips skills already on the list, ignoring case, and honours the limit', () => {
    expect(searchSkills('react', ['react'])).not.toContain('React');
    expect(searchSkills('a', [], 5)).toHaveLength(5);
  });
});

describe('India cities', () => {
  it('lists each city once', () => {
    const names = INDIA_CITIES.map((city) => city.name);
    expect(new Set(names).size).toBe(names.length);
  });
});
