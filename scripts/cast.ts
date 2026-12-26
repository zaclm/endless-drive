/**
 * Writes the fifty characters out for people to read (design/people/) and for the model maker (art/cast.json).
 * The one place where they are written down is src/sim/cast/. Run: node scripts/cast.ts
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { CAST, CIRCLES, soul } from '../src/sim/cast/cast.ts';
import { CHATS, WORDS } from '../src/sim/cast/chats.ts';
import { PLACES } from '../src/sim/cast/places.ts';
import type { Soul } from '../src/sim/cast/soul.ts';

const root = new URL('../', import.meta.url), out = new URL('design/people/', root), put = (name: string, text: string) => writeFileSync(new URL(name, out), text);
const clock = (h: number) => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`;
const share = (v: number) => `${'●'.repeat(Math.round(v * 5))}${'○'.repeat(5 - Math.round(v * 5))}`, first = (id: string) => soul(id).name.split(' ')[0]!;
const looks = ({ figure: f }: Soul) => [f.sex === 'm' ? 'man\'s build' : 'woman\'s build', (f.w ?? 1) > 1.12 ? 'broad' : (f.w ?? 1) < 0.93 ? 'slight' : '', (f.belly ?? 0) > 0.3 ? 'round in the middle' : '', f.hair && f.hair !== 'none' ? `hair: ${f.hair}` : '', f.beard ? `beard: ${f.beard}` : '', f.hat ? `on the head: ${f.hat}` : '', f.glasses ? `glasses: ${f.glasses}` : '', `wears: ${[f.top, f.top === 'dress' || f.top === 'gown' ? '' : (f.legs ?? 'trousers'), f.shoes ?? 'shoe'].filter(Boolean).join(', ')}`, f.extra?.length ? `carries: ${f.extra.join(', ')}` : ''].filter(Boolean).join(' · ');
const DOING = { stand: 'stands', sit: 'sits', work: 'works', lean: 'leans', look: 'looks around', stroll: 'walks up and down', in: 'indoors' } as const;

function page(s: Soul): string {
  const [warm, talk, nerve] = s.temper, talks = CHATS.filter((c) => c.who.includes(s.id)), words = WORDS.filter((w) => w.from === s.id || w.to === s.id);
  return `## ${s.name}, ${s.age}\n\n*${s.work}*\n\n**Looks.** ${looks(s)}\n\n**Temper.** warm ${share(warm)} · talkative ${share(talk)} · easily startled ${share(nerve)}\n\n**Past.** ${s.past}\n\n**Wants.** ${s.wants}\n\n**Hides.** ${s.hides}\n\n**Manner.** ${s.manner}\n\n**A day.** ${s.day.map(([h, p, d]) => `${clock(h)} ${d === 'in' ? 'home' : `${PLACES[p].name} (${DOING[d]})`}`).join(' → ')}\n\n**To the others.**\n${Object.entries(s.ties).map(([id, t]) => `- ${soul(id).name}: ${t}`).join('\n')}\n\n**Tells you, a piece at each meeting.**\n${s.tells.map((t, n) => `${n + 1}. "${t}"`).join('\n')}\n\n**First words:** "${s.hello}"  \n**Horn:** "${s.honk}" · **Too fast:** "${s.fast}"  \n**Rain:** "${s.rain}" · **Night:** "${s.night}" · **Goodbye:** "${s.bye}"\n\n**Talks with** ${[...new Set(talks.map((c) => first(c.who[0] === s.id ? c.who[1] : c.who[0])))].join(', ')}.${words.length ? `\n\n**Words you may carry.**\n${words.map((w) => `- ${first(w.from)} → ${first(w.to)}: "${w.say}"`).join('\n')}` : ''}\n`;
}

mkdirSync(out, { recursive: true });
CIRCLES.forEach((c, n) => put(`${n + 1}-${c.id}.md`, `# ${c.name}\n\n${c.about}\n\n${c.people.map(page).join('\n---\n\n')}`));
put('6-conversations.md', `# What they say to each other\n\nYou hear these when two of them meet near you. ${CHATS.length} talks.\n\n${CHATS.map((c) => `### ${first(c.who[0])} and ${first(c.who[1])}${c.when ? ` (${{ rain: 'in the rain', night: 'after dark', day: 'by day' }[c.when]})` : ''}${c.after ? ` (once you have passed on "${WORDS.find((w) => w.id === c.after)!.say}")` : ''}\n\n${c.lines.map(([k, t]) => `**${first(c.who[k])}:** ${t}  `).join('\n')}\n`).join('\n')}`);
put('README.md', `# The fifty\n\nWritten by hand in \`src/sim/cast/\`; these pages are made from it with \`node scripts/cast.ts\`, so change it there.\nEverybody here is made up. Nobody is a real person.\n\n## How they are meant\n\n- They have lives that go on without you. They keep hours, meet, talk, get wet, go home.\n- You can stop beside them and talk. They remember you, and tell you a little more each time.\n- They talk to each other, and you can listen.\n- Some have something they cannot say themselves. If you have heard enough, you may mention it to the right person. Nobody asks you to. There is no list, no goal, no reward and no wrong answer; the town just moves on a little.\n- No missions, points, police, damage or hurry (CLAUDE.md, rule 2).\n\n## Who is who\n\n${CIRCLES.map((c, n) => `### [${c.name}](${n + 1}-${c.id}.md)\n\n| | Age | | |\n|---|---|---|---|\n${c.people.map((s) => `| **${s.name}** | ${s.age} | ${s.work} | ${s.hides} |`).join('\n')}\n`).join('\n')}\n## What runs through the town\n\n${WORDS.map((w) => `- **${first(w.from)} and ${first(w.to)}:** "${w.say}"`).join('\n')}\n\n## Places\n\n${Object.values(PLACES).map((p) => `- **${p.name}**: ${p.about}`).join('\n')}\n\nAll conversations: [6-conversations.md](6-conversations.md)\n`);
writeFileSync(new URL('art/cast.json', root), JSON.stringify(CAST.map((s) => ({ id: s.id, figure: s.figure, ink: s.ink, wear: s.wear ?? [0, 0] })), null, 1));
console.log(CAST.length, 'people,', CHATS.length, 'talks,', WORDS.length, 'words to carry');
