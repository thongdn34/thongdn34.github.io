// The words for the Swiss, Sandbox, Bento and Spatial designs. The Garden design
// (index.html) writes the same words directly in its HTML.
// Do not rewrite, extend or invent claims about the owner.
import type { Group } from './data';

export const profile = {
  name: 'Dam Nhat Thong',
  shortName: 'Thong',
  role: 'Fullstack developer',
  city: 'Ho Chi Minh City',
  intro: 'Fullstack developer in Ho Chi Minh City. I build web apps end to end with TypeScript, React, Vue and Node.js.',
  github: 'https://github.com/thongdn34',
  site: 'https://thongdn34.github.io/',
  source: 'https://github.com/thongdn34/thongdn34.github.io',
  contact: 'The quickest way to reach me is through GitHub. Off the keyboard I am a Madridista.',
};

export interface Project {
  id: string;
  title: string;
  description: string;
  tags: string[];
  /** Keys that match `stack[].id`. */
  stack: string[];
  /** Colour group, matching the repository's main language on GitHub. */
  group: Group;
  repo: string;
  live?: { label: string; url: string };
}

export const projects: Project[] = [
  {
    id: "subframe",
    title: "Subframe",
    description:
      "A local video player with subtitle search and offline playback.",
    tags: ["Python", "Flask", "JavaScript"],
    stack: ["python"],
    group: "other",
    repo: "https://github.com/thongdn34/SubtitleDownloader",
  },
  {
    id: 'musiverion',
    title: 'Musiverion',
    description: 'A desktop app that gives musicians version history and project-file locks on Git LFS, with audio comparison in its command-line tool. Still in development.',
    tags: ['Rust', 'Tauri', 'Git LFS', 'React'],
    stack: ['typescript', 'react'],
    group: 'other',
    repo: 'https://github.com/thongdn34/musiverion',
  },
  {
    id: 'guess',
    title: 'Guess the Word',
    description: 'A real-time Vietnamese word game for up to 6 players in a room.',
    tags: ['Next.js', 'Firebase', 'OpenAI'],
    stack: ['typescript', 'react', 'nextjs', 'firebase'],
    group: 'ts',
    repo: 'https://github.com/thongdn34/guess-the-word-name',
    live: { label: 'Play it', url: 'https://guess-the-word-name.vercel.app' },
  },
  {
    id: 'rag',
    title: 'RAG Assistant',
    description: 'A demo assistant for a fictional construction company. It answers from company documents with page citations and asks for approval before it files a leave request or an RFI.',
    tags: ['FastAPI', 'LangGraph', 'MCP', 'pgvector'],
    stack: ['typescript', 'react', 'nextjs', 'python', 'postgresql', 'docker'],
    group: 'other',
    repo: 'https://github.com/thongdn34/rag-assistant',
  },
  {
    id: 'hiring',
    title: 'Hiring Desk',
    description: 'A prototype interview app. Candidates answer six questions, Gemini suggests scores for typed answers and HR can override them.',
    tags: ['Next.js', 'FastAPI', 'PostgreSQL', 'Gemini API'],
    stack: ['typescript', 'react', 'nextjs', 'python', 'postgresql', 'docker'],
    group: 'other',
    repo: 'https://github.com/thongdn34/hiring-desk',
  },
];

/** `note` is used for tools that none of the featured projects cover. */
export const stack: { id: string; label: string; note?: string }[] = [
  { id: 'typescript', label: 'TypeScript' },
  { id: 'react', label: 'React' },
  { id: 'nextjs', label: 'Next.js' },
  { id: 'vue', label: 'Vue 3', note: 'user-management, a Vue 3 and Pinia dashboard, and the Vue skills merged into vudovn/ag-kit.' },
  { id: 'nestjs', label: 'NestJS', note: 'keyloop-coding-challenge, a service booking app with a NestJS REST API.' },
  { id: 'node', label: 'Node.js', note: 'keyloop-coding-challenge, a service booking app whose API runs on Node.js.' },
  { id: 'python', label: 'Python' },
  { id: 'postgresql', label: 'PostgreSQL' },
  { id: 'prisma', label: 'Prisma', note: 'my-restaurant-app, built with Next.js, Prisma and tRPC.' },
  { id: 'firebase', label: 'Firebase' },
  { id: 'docker', label: 'Docker' },
];
