import { describe, expect, it } from 'vitest';

import { parseTable, splitRows } from '../importers';
import { newPackage, type PackageUnit } from '../package';
import { csvCell, planCsv, planFileName, planHtml } from '../planExport';

const units: PackageUnit[] = [
  {
    id: 'u1',
    title: 'Fractions, part 1',
    lessons: [
      {
        id: 'a',
        title: 'Halves "and" wholes',
        minutes: 25,
        pages: '4–9',
        steps: ['Fold a paper', 'Shade, then cut'],
        links: [{ label: 'Video', url: 'https://example.org/halves' }, { label: 'Open lesson', url: 'https://example.org/b' }],
        questions: ['Half of 4?', 'Half of 7?', 'Half of 10?'],
        answers: ['2', '', '5'],
        notes: 'Use counters.\nGo slow.',
        standards: ['CCSS.MATH.CONTENT.3.NF', 'TEKS 3.3A'],
        versions: { easier: { steps: ['Fold only'], questions: [] }, harder: { steps: [], questions: ['Half of 13?'], answers: ['6.5'] } },
        themes: [{ theme: 'Dinosaurs', steps: ['Share dino snacks in half'], questions: [] }],
      },
      { id: 'b', title: 'Quarters', steps: [], links: [], questions: [] },
    ],
  },
  { id: 'u2', title: 'Review', lessons: [{ id: 'c', title: 'Pizza day', steps: ['Cut the pizza'], links: [], questions: [] }] },
];
const strip = (u: PackageUnit[]) => JSON.parse(JSON.stringify(u.map((x) => ({ title: x.title, lessons: x.lessons.map(({ id: _id, ...l }) => l) }))));

describe('plan export', () => {
  it('round-trips through the spreadsheet importer', () => {
    const csv = planCsv({ units });
    expect(splitRows(csv)[0]).toEqual(['Unit', 'Lesson', 'Pages', 'Minutes', 'Link', 'Steps', 'Questions', 'Answers', 'Notes', 'Standards', 'Easier steps', 'Easier questions', 'Easier answers', 'Harder steps', 'Harder questions', 'Harder answers', 'Theme: Dinosaurs steps', 'Theme: Dinosaurs questions', 'Theme: Dinosaurs answers']);
    const back = parseTable(csv);
    expect(back.warnings).toEqual([]);
    expect(strip(back.units)).toEqual(strip(units));
  });

  it('round-trips themes named like a level or the main lesson ("Easy", "Hard", "Student")', () => {
    const themed: PackageUnit[] = [
      {
        id: 'u',
        title: 'Space',
        lessons: [
          {
            id: 'x',
            title: 'Orbits',
            steps: ['Read'],
            links: [],
            questions: ['Main Q'],
            versions: { easier: { steps: ['Level step'], questions: [] } },
            themes: [
              { theme: 'Easy', steps: ['Easy theme'], questions: [] },
              { theme: 'Hard', steps: [], questions: ['Hard theme Q'], answers: ['A'] },
              { theme: 'Student', steps: ['Student theme'], questions: [] },
            ],
          },
        ],
      },
    ];
    const back = parseTable(planCsv({ units: themed }));
    expect(back.warnings).toEqual([]);
    expect(strip(back.units)).toEqual(strip(themed));
  });

  it('keeps a plain plan to the usual columns', () => {
    const csv = planCsv({ units: [units[1]] });
    expect(csv.split('\n')[0]).toBe('Unit,Lesson,Pages,Minutes,Link,Steps,Questions,Answers,Notes');
    expect(csv.split('\n')[1]).toBe('Review,Pizza day,,,,Cut the pizza,,,');
  });

  it('keeps formulas from running in spreadsheets, and imports them back as text', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell('+1 more')).toBe("'+1 more");
    expect(csvCell(-3)).toBe('-3');
    expect(splitRows(`Unit,Lesson\nA,"'=2+2 practice"`)[1][1]).toBe('=2+2 practice');
  });

  it('quotes cells safely', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('tab\there')).toBe('tab here');
    expect(csvCell(12)).toBe('12');
    expect(planFileName({ title: 'Space Math: Year 1!' }, 'csv')).toBe('Space-Math-Year-1.csv');
    expect(planFileName({ title: '  ' }, 'pdf')).toBe('lesson-plan.pdf');
  });

  it('prints a teacher’s guide with every lesson, version, and answer', () => {
    const html = planHtml(newPackage({ title: 'Fractions <Fun>', units, subjects: ['math'], attribution: '© Maple' }), 'Maple Room');
    expect(html).toContain('Fractions &lt;Fun&gt;');
    expect(html).toContain('By Maple Room');
    expect(html).toContain('3. Pizza day');
    expect(html).toContain('🌱 Easier version');
    expect(html).toContain('🎨 Dinosaurs version');
    expect(html).toContain('→ 6.5');
    expect(html).toContain('Math 3.NF · Fractions');
    expect(html).toContain('© Maple');
  });
});
