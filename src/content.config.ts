import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

/**
 * Content rule: every entry is real LikeBirds content (with its source), a plausible
 * `draft` for the pitch (source says what to confirm), or a `placeholder`. Designs show
 * drafts as finished copy: no bracketed placeholders in rendered output.
 * One JSON file per entry so the hub can add, edit and delete entries on disk.
 */
const status = z.enum(['real', 'draft', 'placeholder']); // draft = plausible pitch content, to confirm
const json = (base: string) => glob({ pattern: '*.json', base: `./src/content/${base}`, generateId: ({ entry }) => entry.replace(/\.json$/, '') });

export const FORMATS = [
  'Show & tell', "Let's talk about", 'Action lab', 'A.Club+', 'Book club', 'LB flock', 'LB mixer', 'Summer wrap up',
  'Coworking @sea', 'Urban Hunt', 'X-mas dinner', 'Bday', 'Ping-pong',
] as const;

const programme = defineCollection({
  loader: json('programme'),
  schema: z.object({
    format: z.enum(FORMATS),
    kind: z.enum(['learning', 'social']),
    title: z.string(),
    summary: z.string(),
    date: z.string().optional(),          // ISO date "2027-02-12" or "[placeholder]"
    time: z.string().optional(),          // "12:30" or "[placeholder]"
    host: z.string().optional(),          // member id or "[placeholder]"
    location: z.string().optional(),
    openToExternals: z.boolean().optional(),
    order: z.number().default(0),
    status,
    source: z.string(),
  }),
});

const members = defineCollection({
  loader: json('members'),
  schema: z.object({
    name: z.string(),
    work: z.string(),
    gives: z.array(z.string()).default([]),   // know-how they bring to the table
    seeks: z.array(z.string()).default([]),   // what they want to learn
    side: z.enum(['experienced', 'newer']).optional(),
    portrait: z.string().optional(),          // asset name in public/assets/manifest.json
    optIn: z.boolean().default(false),        // only opt-in members are shown with a face
    consentNote: z.string().optional(),
    status,
    source: z.string(),
  }),
});

const books = defineCollection({
  loader: json('books'),
  schema: z.object({
    title: z.string(),
    author: z.string(),
    pickedBy: z.string(),                     // member id or "[placeholder]"
    why: z.string(),
    cover: z.string().optional(),             // asset name
    status,
    source: z.string(),
  }),
});

const quotes = defineCollection({
  loader: json('quotes'),
  schema: z.object({
    text: z.string(),
    name: z.string(),
    role: z.string().optional(),
    channel: z.string(),                      // "likebirds.be", "Google review"...
    date: z.string().optional(),
    member: z.string().optional(),            // member id when the quote is from a member
    status,
    source: z.string(),
  }),
});

const copy = defineCollection({
  loader: json('copy'),
  schema: z.object({
    label: z.string(),                        // what this line is for
    text: z.string().optional(),
    items: z.array(z.object({ label: z.string(), value: z.string().optional(), note: z.string().optional() })).optional(),
    alternatives: z.array(z.string()).optional(),
    note: z.string().optional(),
    status,
    source: z.string(),
  }),
});

export const collections = { programme, members, books, quotes, copy };
