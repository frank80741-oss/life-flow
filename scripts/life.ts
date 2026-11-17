// 在終端機裡跑一條人生，把過程印出來：npm run life -- 名字 [種子]
// 選擇是隨機的（偶爾猶豫），用來在沒有畫面時檢查內容和流程。
import { ContentError, createGame, createRng } from '../src/engine/index.ts';
import { loadContent } from './lib/loadContent.ts';

const [name = '小明', seed = String(Date.now())] = process.argv.slice(2);
let content;
try {
  content = loadContent();
} catch (e) {
  if (!(e instanceof ContentError)) throw e;
  console.error(`✗ ${e.message}`);
  process.exit(1);
}
const game = createGame(content, { name, seed });
const player = createRng(`${seed}-player`);
const line = (s = '') => console.log(s);

for (let scene = game.scene; ; ) {
  if (scene.type === 'birth') {
    line(`【投胎】${scene.name}，你出生在${scene.yearText}。`);
    line(`　${scene.homeText}。長大後，你會成為一名${scene.jobName}。`);
  } else if (scene.type === 'interlude') {
    line(`\n　⋯ ${scene.fromAge} 歲 → ${scene.toAge} 歲 ⋯`);
    for (const b of scene.beats) {
      if (b.kind === 'snippet') line(`　${b.age} 歲　${b.text}`);
      if (b.kind === 'era') line(`　${b.age} 歲　${b.icon} ${b.year} 年　${b.text}`);
      if (b.kind === 'moment') line(`　${b.age} 歲　${b.icon}【片段】${b.text}（${b.button}）`);
    }
  } else if (scene.type === 'choice') {
    line(`\n【${scene.age} 歲・${scene.year} 年】${scene.icon} ${scene.text}　〔${scene.cardId}〕`);
    const open = scene.options.flatMap((o, k) => (o.locked ? [] : [k]));
    const hesitated = player.next() < 0.15;
    const pick = hesitated ? scene.defaultOption : player.pick(open);
    scene.options.forEach((o, k) => {
      const mark = k === pick ? '▶' : '　';
      line(`　${mark} ${o.locked ? `🔒 ${o.label}——${o.locked}` : o.label}`);
    });
    if (hesitated) line('　（你猶豫了。人生沒有等你。）');
    scene = game.advance({ option: pick, hesitated });
    continue;
  } else if (scene.type === 'fate') {
    line(`\n【${scene.age} 歲・命運敲門】${scene.text}　（${scene.causal ? '自己種的因' : '純運氣'}）`);
  } else {
    line('\n════════ 結局 ════════');
    for (const ch of scene.chapters) {
      line(`\n〈${ch.title}〉${ch.fromYear} — ${ch.toYear}`);
      ch.lines.forEach((l) => line(`　${l}`));
    }
    line(`\n〈${scene.endAge} 歲〉${scene.born + scene.endAge}`);
    line(`　${scene.name}，`);
    scene.finalLines.forEach((l) => line(`　${l}`));
    line(`　${scene.closing}`);
    if (scene.ghost) line(`\n　${scene.ghost.lead}\n　${scene.ghost.body}`);
    line(`\n${scene.headline}`);
    line(scene.stats.map((s) => `${s.name} ${s.value}`).join('　'));
    line(`\n「${scene.question}」— 人生教練`);
    line(`\n分享：${scene.shareText}`);
    line(`\n（種子：${seed}　用同一個名字和種子可以重現這條人生）`);
    break;
  }
  scene = game.advance();
}
