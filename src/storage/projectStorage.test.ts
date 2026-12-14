import { afterEach, describe, expect, it, vi } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import { isHostedDemo, loadProject, resetProject, saveProject } from './projectStorage';

function mockOrigin(hostname: string) {
  const storage = {
    getItem: vi.fn(() => JSON.stringify({ ...sampleProject, site: { ...sampleProject.site, client_name: 'Private test record' } })),
    setItem: vi.fn(),
    removeItem: vi.fn(),
  };
  vi.stubGlobal('window', { location: { hostname }, localStorage: storage });
  return storage;
}
afterEach(() => vi.unstubAllGlobals());

describe('project privacy boundaries', () => {
  it('does not read, write or delete prior records on shared public Pages origins', () => {
    const storage = mockOrigin('example.github.io');
    expect(isHostedDemo()).toBe(true);
    expect(loadProject()).toEqual(sampleProject);
    saveProject(sampleProject);
    expect(resetProject()).toEqual(sampleProject);
    expect(storage.getItem).not.toHaveBeenCalled();
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(storage.removeItem).not.toHaveBeenCalled();
  });
  it('preserves local field-app storage', () => {
    const storage = mockOrigin('flightops.invalid');
    expect(isHostedDemo()).toBe(false);
    expect(loadProject().site.client_name).toBe('Private test record');
    saveProject(sampleProject);
    expect(storage.setItem).toHaveBeenCalledTimes(1);
    resetProject();
    expect(storage.removeItem).toHaveBeenCalledTimes(1);
  });
  it('uses a fictional client, operator and property for the public fixture', () => {
    expect(sampleProject.site.client_name).toBe('Example client');
    expect(sampleProject.operators[0].name).toBe('Example operator');
    expect(sampleProject.site.location_label).toContain('no real property');
  });
});
