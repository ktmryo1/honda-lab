// Store names must come from an explicit shop phrase, never the first arbitrary quoted span.
const closed = /閉店|閉業|閉館|休業|営業終了|営業を終了|店じまい|閉鎖/;
const skip = /期間限定|限定店|ポップアップ|POP[ -]?UP|日だけの|イベント|展覧会|展示会|個展|販売会|フェスタ|フェスティバル|ワークショップ|ランキング|年間PV|PV\d|募集|駐車場|事故|火災|閉校|葬儀|葬ホール|パチンコ|カジノ|風俗/iu;
const topic = /オープン|開店|開業|出店|周年|移転|新店舗|新店|店舗目|リニューアル|開いた|開く|開いて|限定メニュー|コラボメニュー|新メニュー|新商品|ライトアップ|新業態|実店舗|営業開始|OPEN/i;
const products = /米粉ベーグル|米粉菓子|海鮮丼|ベーグル|おにぎり定食|焼き菓子|めんたいフランス|かしわめし|チーズケーキ|アップルパイ|フランス菓子|お好み焼き|サムギョプサル|いなりずし|麻辣湯|マーラータン|サンドイッチ|ドーナツ|クレープ|生ドーナツ|焼き鳥|もつ鍋|スパイスカレー|みそラーメン|中華そば|醤油らぁ麺|焼肉定食|天ぷら定食|シャトーブリアン|どら焼き|アサイーボウル/;
const categories = [
  ["ラーメン", /ラーメン|らぁ?めん|らぁ?麺|中華そば|拉麺|油組/],
  ["スイーツ", /スイーツ|菓子|パティスリー|クレープ|ドーナツ|アイスクリーム|デザート|パイ専門店|かき氷|ショコラ/],
  ["パン", /ベーグル|ベーカリー|パン店|ベーカリ|BAKERY|サンドイッチ/iu],
  ["カフェ・喫茶", /喫茶|カフェ|CAFE|COFFEE|珈琲|コーヒー|ティー専門店/iu],
  ["食事・お酒", /もつ鍋|カレー|うどん|蕎麦|焼肉|焼き肉|焼き鳥|焼鳥|居酒屋|レストラン|もんじゃ|鍋|ピザ|お好み焼|食堂|定食|麻辣|韓国|マーラータン|焼きとり|やきとり|料理|ステーキ|ビストロ|牛カツ|すし|寿司|ずし|しゃぶ|酒場|ハンバーガー|日本酒|バーガー|立ち飲み|イタリアン|ダイニング/],
  ["買い物", /ショッピング|百貨店|商業施設|小売|ディスカウント|ストア|コンビニ|スーパー|ローソン|マックスバリュ|ダイレックス|リユース|家具|セレクト店|青果店|再販店/],
  ["おでかけ", /公園|カラオケ|ホテル|ゲーム|ミュージアム|動植物園/],
];

function locality(text) {
  return text.match(/^[一-龠々ぁ-んァ-ヶー]{1,7}郡[一-龠々ぁ-んァ-ヶー]{1,8}?[町村]/u)?.[0]
    ?? text.match(/^[一-龠々ぁ-んァ-ヶー]{1,8}?市(?:[一-龠々ぁ-んァ-ヶー]{1,4}区)?/u)?.[0]
    ?? text.match(/^(?:[一-龠々ぁ-んァ-ヶー]{1,7}郡)?[一-龠々ぁ-んァ-ヶー]{1,8}?[町村]/u)?.[0];
}

const quotes = s => [...s.matchAll(/[「『]([^「」『』\n]{1,80})[」』]/gu)];

function keizaiName(title, desc) {
  const full = title + " " + desc;
  if (!topic.test(full) || /映画|テレビ|団体|就労支援|キャンプで|遊漁船|コンサート|企画展|料理教室|各店で|オンラインストア|周年祭/.test(full)) return;
  const names = quotes(desc);
  const shop = names.find(q => {
    const before = desc.slice(0, q.index);
    const after = desc.slice(q.index + q[0].length);
    if (/フェス|キャンペーン|展$|企画$|マーケット開催|大会|プロジェクト|セミナー/.test(q[1])) return false;
    return /(?:店|新店舗|店舗|直売所|ショッピングモール|商業施設|カフェ|ホテル|居酒屋|酒場|ベーカリー|スーパー|レストラン|ブランド|バー|ストア|食堂|パティスリー|専門の|提供する|の店)$/.test(before) ||
      (/^（(?:TEL|[^（）]{1,12}[市町村区])/.test(after) && (!before || title.includes(q[1]) || /の$/.test(before))) ||
      (!before && /^が/.test(after) && /オープン|開店|営業開始/.test(desc));
  });
  if (!shop) return;
  // When a venue and an outlet both occur, prefer the specific branch.
  const tenant = names.find(q => /(?:の店|実店舗|新店舗|専門店|飲食店|カフェ|バー|食堂)$/.test(desc.slice(0,q.index)) ||
    (q.index > shop.index && (/^を開い/.test(desc.slice(q.index+q[0].length)) ||
      (!/新商品|発売|限定メニュー|新メニュー/.test(desc) && quotes(title).some(t => q[1].includes(t[1]))))));
  return (tenant ?? shop)[1];
}

function openingName(title) {
  if (!/オープン|開業|開店|OPEN|出店/i.test(title)) return;
  const eligible = quotes(title).filter(q => {
    const tail = title.slice(q.index + q[0].length);
    return /^(?:が|は|を|にリニューアル|[ 　！!]*\d+月|[ 　！!]*(?:オープン|開店|開業|グランドオープン))/.test(tail)
      && !/^が.{0,10}跡地/.test(tail) && /オープン|開店|開業|出店|OPEN/i.test(tail);
  });
  return eligible.length === 1 ? eligible[0][1] : undefined;
}

export function extract(source, { title, description = "" }) {
  if (closed.test(title + description) || skip.test(title + description) || /<|https?:|電話番号/.test(title)) return;
  let name, city;
  const header = title.match(/^【([^】]+)】/)?.[1] || "";
  if (source.type === "open") {
    name = title.match(/^【開店】(.+)$/)?.[1];
    if (!description.startsWith(source.prefecture)) return;
    const address = description.match(/住所\s*(?:〒\s*[\d-]+\s*)?([^ ]{1,4}?[都道府県])/u)?.[1];
    if (address && address !== source.prefecture) return;
    city = locality(description.split("住所")[1]?.split(source.prefecture)[1]?.trim() || description.slice(source.prefecture.length));
  } else if (source.type === "kumaon") {
    name = title.match(/^【.+?[市町村区]】([^｜]+)｜/)?.[1];
    city = locality(header);
  } else if (source.type === "keizai") {
    name = keizaiName(title, description);
    city = [...description.matchAll(/（([^（） 、]{2,22})/gu)].map(match => locality(match[1])).find(Boolean);
    city ??= source.area;
  } else {
    name = openingName(title);
    city = locality(header) ?? source.area;
    if (source.type === "sanpo") city = /^(?:時津町|長与町|.+市)$/.test(header) ? header : "長崎市";
  }
  name = name?.trim().replace(/\s+/gu, " ");
  if (!city || !name || name.length > 75 || /[<>\r\n]|TEL|https?:|まとめ|発売|展示|オープン|周年|閉店|開店|開催|新商品|新メニュー|フェア|プロジェクト|選手権|まつり|セール|ツアー|コンテスト|グランプリ|記念日|キャンペーン/u.test(name)) return;
  const text = title + " " + description;
  const genre = categories.find(([, pattern]) => pattern.test(text))?.[0] ?? "店舗・施設";
  // Attribute products to the article only when explicitly named outside the shop name.
  const trendingItem = source.type === "open" ? null : text.replaceAll(name, "").match(products)?.[0] ?? null;
  // Venue tokens disambiguate a shortened name when another source includes the branch.
  const venue = title.replace(/^【[^】]+】/, "").match(/(?:^|・)「?([一-龠々ぁ-んァ-ヶー]{3,25}?)」?(?:の?\d+階)?に(?=施設初|「|『|、)/u)?.[1] ?? "";
  return { name, area: source.prefecture + city, genre, trendingItem, venue };
}

export function closure(source, { title, description }) {
  if (!closed.test(title) || /再開|移転|リニューアル|跡地/.test(title)) return;
  if (source.type === "open" && description.startsWith(source.prefecture)) return title.match(/^【閉店】(.+)$/)?.[1];
  if (quotes(title).length === 1 && /[」』].{0,25}(?:閉店|閉業|閉館|営業終了)/.test(title)) return quotes(title)[0][1];
}
