// 唱片目录：480 个专辑（160 个 10 张 + 320 个 5 张）= 3200 张，160 位作者，16 个类型。
// 全部由固定种子程序化生成：同一布局下每次重开，作者名 / 专辑名 / 封面都完全一致。

import { mulberry32, hash32, shuffle } from '../util/rng.js';

export const ALBUM_COUNT = 480;
export const RECORD_COUNT = 3200;
export const ARTIST_COUNT = 160;
export const GENRE_COUNT = 16;
export const CATALOG_SEED = 20261228;

export const GENRES = [
  '城市流行', '摇滚', '爵士', '电子', '民谣', '动画原声', '演歌', '古典',
  '嘻哈', '雷鬼', '氛围', '朋克', '灵魂', '放克', '金属', '治愈',
];

// 40 个姓 × 16 个名 = 640 种组合，洗牌后取前 160 个
const SURNAMES = [
  '佐藤', '高桥', '渡边', '伊藤', '小林', '加藤', '吉田', '山田', '铃木', '山口',
  '松本', '井上', '木村', '林', '清水', '山崎', '森', '冈田', '藤田', '长谷川',
  '石井', '村上', '近藤', '石田', '小川', '前田', '堀田', '竹内', '金子', '和田',
  '小野', '大桥', '内田', '片山', '秋山', '早川', '松田', '横山', '宫崎', '宫本',
];
const GIVEN = [
  '遥', '凛', '翔', '葵', '健', '美咲', '直树', '由纪',
  '拓海', '千寻', '悠真', '结衣', '莲', '阳菜', '大辅', '彩',
];

// 每个类型 5 个"前缀词"，配合 16 个"后缀词"组成专辑名（同一作者内不重复）
const TITLE_A = [
  ['霓虹', '街角', '末班', '雨后', '天台'],
  ['烈焰', '铁锈', '轰鸣', '破晓', '狂想'],
  ['蓝调', '午夜', '烟雾', '丝绒', '萨克斯'],
  ['脉冲', '信号', '回路', '零一', '合成'],
  ['木吉', '山风', '稻田', '故乡', '篝火'],
  ['星空', '机甲', '魔法', '少年', '旅程'],
  ['雪国', '津轻', '酒场', '海峡', '泪雨'],
  ['月光', '四季', '晨钟', '弦音', '夜曲'],
  ['街区', '节拍', '麦克', '涂鸦', '节奏'],
  ['海风', '椰林', '太阳', '浪潮', '午后'],
  ['薄雾', '潮汐', '极光', '空白', '浮游'],
  ['反叛', '噪音', '地下', '宣言', '火花'],
  ['灵魂', '心跳', '南方', '温暖', '祈祷'],
  ['律动', '闪亮', '舞池', '复古', '派对'],
  ['钢铁', '暗黑', '闪电', '地狱', '咆哮'],
  ['晴空', '微风', '森林', '暖阳', '溪流'],
];
const TITLE_B = [
  '夜曲', '散步', '时刻', '来信', '日记', '风景', '记忆', '独白',
  '故事', '旅途', '旋律', '回声', '幻影', '诗集', '慢板', '序章',
];

/** 三位数补零 */
export const pad3 = (n) => String(n).padStart(3, '0');

/**
 * 生成目录。
 * 分配规则：编号 id = 1..480；id % 3 === 1 的是 10 张专辑（160 个），其余是 5 张专辑（320 个）；
 * 作者 = floor((id-1)/3)，每人正好 1 个 10 张 + 2 个 5 张 = 20 张；类型 = 作者序号 % 16。
 */
export function buildCatalog(seed = CATALOG_SEED) {
  const rng = mulberry32(seed);

  // 作者名
  const combos = [];
  for (const s of SURNAMES) for (const g of GIVEN) combos.push(s + g);
  shuffle(rng, combos);
  const artists = combos.slice(0, ARTIST_COUNT).map((name, i) => ({
    index: i,
    name,
    genre: i % GENRE_COUNT,
  }));

  const albums = [];
  const recordToAlbum = new Uint16Array(RECORD_COUNT);
  const recordToSeq = new Uint8Array(RECORD_COUNT);
  const titlesByArtist = new Map();
  let first = 0;

  for (let i = 0; i < ALBUM_COUNT; i++) {
    const id = i + 1;
    const size = id % 3 === 1 ? 10 : 5;
    const artist = artists[Math.floor(i / 3)];
    const genre = artist.genre;

    let pool = titlesByArtist.get(artist.index);
    if (!pool) {
      pool = [];
      for (const a of TITLE_A[genre]) for (const b of TITLE_B) pool.push(a + b);
      shuffle(rng, pool);
      titlesByArtist.set(artist.index, pool);
    }
    const title = pool.pop();

    const album = {
      index: i,
      id,
      size,
      artist: artist.index,
      artistName: artist.name,
      genre,
      genreName: GENRES[genre],
      title,
      label: '#' + pad3(id),
      seed: hash32(seed, id),
      first, // 第一张唱片的全局序号
    };
    albums.push(album);
    for (let k = 0; k < size; k++) {
      recordToAlbum[first + k] = i;
      recordToSeq[first + k] = k;
    }
    first += size;
  }

  if (first !== RECORD_COUNT) throw new Error(`目录张数不对：${first} ≠ ${RECORD_COUNT}`);

  return { seed, albums, artists, genres: GENRES, recordCount: RECORD_COUNT, recordToAlbum, recordToSeq };
}
