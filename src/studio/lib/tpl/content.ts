/**
 * Default copy for the brand-asset templates.
 * Real: from likebirds.be, the 2026 programme and public reviews (see src/content).
 * Draft: plausible pitch content (dates, book picks, first names, questions), to confirm with Vicky
 * and the members before anything is published. Drafts are written as finished copy on purpose:
 * Charles reviews layouts with believable words, never bracketed placeholders.
 */
export const REAL = {
  tagline: 'Creative minds, serious about business',
  opener: 'Ready to take yourself seriously?',
  noDistraction: 'No distraction from home. No loneliness of a solo office.',
  trial: 'A welcome tour, a day of work and the community lunch.',
  hours: 'Monday to Friday, 08:00 to 18:30',
  place: 'Eskimofabriek, Ghent',
  site: 'likebirds.be',
  lunch: 'Not a must, but we encourage it.',
  lunchLong: 'Sit next to someone new. New members are introduced to the table.',
  quotes: [
    { text: 'The moments in between, at the coffee machine or over lunch, are enormously valuable to me.', name: 'Yannis Standaert', role: 'Member' },
    { text: 'Great working space, friendly people and great to get to know people over lunch.', name: 'Monty English', role: 'Google review' },
  ],
  formats: [
    { name: 'Show & tell', summary: 'A member presents an idea or a question; colleagues give honest feedback with fresh eyes.' },
    { name: "Let's talk about", summary: 'One topic, such as tax optimisation or time management, with an outside expert or knowledge from inside the house.' },
    { name: 'Action lab', summary: 'Hands-on session, such as AI for lean entrepreneurs or productivity.' },
    { name: 'A.Club+', summary: 'Accountability track, peer to peer: six sessions and five cowork sessions, closed with a graduation drink.' },
    { name: 'Book club', summary: 'One book twice a year, discussed over two sessions.' },
  ],
  values: ['Open-minded, kind & curious', 'Thrive, not just survive', 'Coworking is about the people', 'Bigger is not better, better is better'],
};

export const DRAFT = {
  when: 'Thursday 4 February, 16:00',
  books: [
    { title: 'Show Your Work!', author: 'Austin Kleon', by: 'Lotte', work: 'illustrator', why: 'It made me post my sketches before they were finished. Two clients found me that way.' },
    { title: 'Four Thousand Weeks', author: 'Oliver Burkeman', by: 'Pieter', work: 'architect', why: 'The best thing I read about saying no to work I don’t want.' },
    { title: 'Company of One', author: 'Paul Jarvis', by: 'Nour', work: 'copywriter', why: 'Staying small on purpose. Every freelancer here should read chapter three.' },
    { title: 'The Creative Act', author: 'Rick Rubin', by: 'Jonas', work: 'sound designer', why: 'I read one page every morning before I open my laptop.' },
  ],
  questions: [
    'What did you learn the hard way this year?',
    'Which tool would you never give up?',
    'Who was your first client, and how did they find you?',
    'What would you teach in twenty minutes?',
  ],
  exchange: { a: 'Pieter', aGives: 'twenty years of quoting clients', b: 'Nour', bGives: 'a crash course in AI tools' },
  tiers: [
    { name: 'Raven', season: '€185', monthly: '€215' },
    { name: 'Falcon', season: '€240', monthly: '€280' },
    { name: 'Phoenix', season: '€295', monthly: '€345' },
    { name: 'Resident Bird', season: '€395', monthly: '€460' },
  ],
};
