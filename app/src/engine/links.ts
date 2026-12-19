import { analyze, type Input } from './session';

const sampleLinks: Partial<Record<string, Input>> = {
  'sample-claims': {
    kind: 'sample',
    url: `${import.meta.env.BASE_URL}samples/claims.txt`,
    name: 'Sample manuscript with planted claim errors',
    seed: `${import.meta.env.BASE_URL}samples/claims.seed.json`,
  },
  'sample-neurips': {
    kind: 'sample',
    url: 'https://arxiv.org/pdf/2510.21310v1',
    name: 'arXiv 2510.21310v1',
    seed: `${import.meta.env.BASE_URL}samples/neurips.seed.json`,
  },
  'sample-attention': {
    kind: 'sample',
    url: 'https://arxiv.org/pdf/1706.03762',
    name: 'Attention Is All You Need (arXiv 1706.03762)',
    seed: `${import.meta.env.BASE_URL}samples/attention.seed.json`,
  },
  'sample-planted': {
    kind: 'sample',
    url: `${import.meta.env.BASE_URL}samples/planted.txt`,
    name: 'Reference list with planted errors',
    seed: `${import.meta.env.BASE_URL}samples/planted.seed.json`,
  },
};

export function runFromHash() {
  const hash = location.hash === '#sample-trail' ? 'sample-claims' : location.hash.slice(1);
  const arxiv = hash.match(/^arxiv-(\d{4}\.\d{4,5}(?:v\d+)?)$/);
  if (arxiv) {
    analyze({ kind: 'arxiv', id: arxiv[1] });
  } else if (Object.hasOwn(sampleLinks, hash)) {
    const sample = sampleLinks[hash];
    if (sample) analyze(sample, hash === 'sample-planted' ? 'quick' : hash === 'sample-claims' ? 'full' : undefined);
  }
}
