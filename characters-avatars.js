/*
 * characters-avatars.js
 * 154 nhân vật { id, name, series, avatar } + hàm tự lấy ảnh từ AniList (chính) và Jikan/MyAnimeList (dự phòng).
 *
 * Cách dùng (chạy trong trình duyệt):
 *   <script src="characters-avatars.js"></script>
 *   <script>
 *     CharacterAvatars.loadAvatars({ onProgress:(done,total,c)=>console.log(done+"/"+total,c.name) })
 *       .then(list => { ... list[i].avatar ... });
 *   </script>
 *
 * - c.avatar luôn có giá trị: ban đầu là thẻ SVG tự sinh (không bao giờ vỡ khung), sau khi tải xong là URL ảnh thật.
 * - Kết quả được lưu trong localStorage nên lần sau không gọi API lại (tải đầu tiên khoảng 1.5 phút do giới hạn tốc độ).
 * - Ghép vào app "Build Your Anime Character" (trường image dùng tên nhân vật n):
 *     C.forEach(c => { const m = CharacterAvatars.characters.find(x => x.name === c.n); if (m) c.image = m.avatar; });
 * - CharacterAvatars.toImageMap() trả về { "Goku": "https://...", ... } để dán vào ô "Nhập JSON" của app.
 */
(function (root) {
  "use strict";

  // Series -> danh sách nhân vật
  const RAW = {
    "Dragon Ball": ["Goku", "Vegeta", "Gohan", "Piccolo", "Frieza", "Cell", "Majin Buu", "Krillin", "Beerus", "Jiren"],
    "One Piece": ["Luffy", "Zoro", "Sanji", "Nami", "Usopp", "Whitebeard", "Kaido", "Nico Robin"],
    "Naruto": ["Naruto", "Sasuke", "Itachi", "Madara", "Kakashi", "Minato", "Jiraiya", "Rock Lee", "Obito", "Pain", "Hashirama", "Gaara"],
    "Bleach": ["Ichigo", "Aizen", "Byakuya", "Kenpachi", "Yamamoto", "Renji", "Uryu"],
    "Jujutsu Kaisen": ["Gojo", "Sukuna", "Toji", "Yuji Itadori", "Megumi", "Nanami", "Mahito", "Yuta", "Hakari"],
    "Demon Slayer": ["Giyu", "Tanjiro", "Zenitsu", "Inosuke", "Muzan", "Rengoku", "Akaza", "Nezuko"],
    "My Hero Academia": ["All Might", "Deku", "Bakugo", "Todoroki", "Shigaraki"],
    "Attack on Titan": ["Levi", "Eren", "Mikasa", "Armin", "Reiner"],
    "Hunter x Hunter": ["Killua", "Gon", "Hisoka", "Kurapika", "Meruem", "Netero"],
    "One Punch Man": ["Saitama", "Genos", "Garou", "Tatsumaki", "Mumen Rider"],
    "Death Note": ["Light Yagami", "L"],
    "Fullmetal Alchemist": ["Edward Elric", "Roy Mustang", "Alphonse"],
    "Fairy Tail": ["Natsu", "Erza", "Gray", "Zeref"],
    "Fate": ["Saber", "Gilgamesh", "Archer", "Heracles"],
    "Seven Deadly Sins": ["Meliodas", "Escanor"],
    "Black Clover": ["Asta", "Yami", "Yuno"],
    "Chainsaw Man": ["Denji", "Makima", "Power"],
    "Sword Art Online": ["Kirito", "Asuna"],
    "Re:Zero": ["Subaru", "Emilia"],
    "Konosuba": ["Kazuma", "Megumin"],
    "Mob Psycho 100": ["Mob", "Reigen"],
    "Berserk": ["Guts", "Griffith"],
    "Spy x Family": ["Loid", "Yor"],
    "Yu Yu Hakusho": ["Yusuke Urameshi", "Hiei"],
    "JoJo": ["Jotaro", "DIO"],
    "Hellsing": ["Alucard"],
    "Code Geass": ["Lelouch"],
    "Slime": ["Rimuru", "Benimaru", "Hakurou", "Shion", "Souei", "Shuna", "Guy Crimson", "Rudra", "Chronoa", "Velzard", "Velgrynd", "Veldora", "Veldanava", "Ivarage", "Feldway", "Diablo", "Testarossa", "Carrera", "Ultima", "Geld", "Milim", "Dino", "Cornu", "Tatsuya Kondou"],
    "Demon King Academy": ["Anos"],
    "Frieren": ["Frieren", "Fern"],
    "Fire Force": ["Shinra"],
    "Overlord": ["Ainz"],
    "Rurouni Kenshin": ["Kenshin"],
    "Dr. Stone": ["Senku"],
    "Tokyo Ghoul": ["Kaneki"],
    "Cowboy Bebop": ["Spike"],
    "Akame ga Kill": ["Esdeath"],
    "Gintama": ["Gintoki"],
    "Evangelion": ["Eva-01"],
    "Haikyuu": ["Hinata Shoyo"],
    "Kuroko no Basket": ["Kuroko"],
    "Steins Gate": ["Okabe"],
    "Madoka Magica": ["Homura"]
  };

  // Tên tìm kiếm đầy đủ cho các nhân vật có tên ngắn hoặc dễ nhầm
  const SEARCH = {
    "Goku": "Son Goku", "Gohan": "Son Gohan", "Luffy": "Monkey D. Luffy", "Zoro": "Roronoa Zoro", "Whitebeard": "Edward Newgate",
    "Naruto": "Naruto Uzumaki", "Sasuke": "Sasuke Uchiha", "Itachi": "Itachi Uchiha", "Madara": "Madara Uchiha", "Kakashi": "Kakashi Hatake",
    "Minato": "Minato Namikaze", "Obito": "Obito Uchiha", "Hashirama": "Hashirama Senju", "Pain": "Pain Nagato",
    "Ichigo": "Ichigo Kurosaki", "Aizen": "Sousuke Aizen", "Byakuya": "Byakuya Kuchiki", "Kenpachi": "Kenpachi Zaraki",
    "Yamamoto": "Genryuusai Yamamoto", "Renji": "Renji Abarai", "Uryu": "Uryuu Ishida",
    "Gojo": "Satoru Gojo", "Sukuna": "Ryomen Sukuna", "Toji": "Toji Fushiguro", "Yuji Itadori": "Yuuji Itadori", "Megumi": "Megumi Fushiguro", "Nanami": "Kento Nanami",
    "Giyu": "Giyuu Tomioka", "Tanjiro": "Tanjirou Kamado", "Zenitsu": "Zenitsu Agatsuma", "Inosuke": "Inosuke Hashibira", "Muzan": "Muzan Kibutsuji", "Rengoku": "Kyoujurou Rengoku", "Nezuko": "Nezuko Kamado",
    "Deku": "Izuku Midoriya", "Bakugo": "Katsuki Bakugo", "Todoroki": "Shouto Todoroki", "Shigaraki": "Tomura Shigaraki",
    "Levi": "Levi Ackerman", "Eren": "Eren Yeager", "Mikasa": "Mikasa Ackerman", "Armin": "Armin Arlert", "Reiner": "Reiner Braun",
    "Killua": "Killua Zoldyck", "Gon": "Gon Freecss", "Hisoka": "Hisoka Morow", "Netero": "Isaac Netero",
    "L": "L Lawliet", "Alphonse": "Alphonse Elric", "Natsu": "Natsu Dragneel", "Erza": "Erza Scarlet", "Gray": "Gray Fullbuster",
    "Saber": "Artoria Pendragon", "Archer": "Emiya Shirou Archer", "Heracles": "Heracles Berserker",
    "Yami": "Yami Sukehiro", "Subaru": "Subaru Natsuki", "Kazuma": "Kazuma Satou", "Mob": "Shigeo Kageyama", "Reigen": "Arataka Reigen",
    "Power": "Power Chainsaw Man", "Loid": "Loid Forger", "Yor": "Yor Forger", "Jotaro": "Jotaro Kujo",
    "Lelouch": "Lelouch Lamperouge", "Rimuru": "Rimuru Tempest", "Ainz": "Ainz Ooal Gown", "Kenshin": "Kenshin Himura",
    "Senku": "Senku Ishigami", "Kaneki": "Ken Kaneki", "Spike": "Spike Spiegel", "Gintoki": "Gintoki Sakata",
    "Veldora": "Veldora Tempest", "Milim": "Milim Nava", "Anos": "Anos Voldigoad", "Yuta": "Yuuta Okkotsu", "Hakari": "Kinji Hakari", "Shinra": "Shinra Kusakabe",
    "Eva-01": "Evangelion Unit-01", "Hinata Shoyo": "Shouyou Hinata", "Kuroko": "Tetsuya Kuroko", "Okabe": "Rintarou Okabe", "Homura": "Homura Akemi"
  };

  const CACHE_KEY = "characters_avatar_cache_v1";
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  const norm = s => (s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const hue = s => { let h = 0; for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) % 360; return h; };

  // Ảnh dự phòng: thẻ SVG tự sinh (tên viết tắt, màu theo tên, series)
  function fallback(c) {
    const h = hue(c.name);
    const ini = c.name.split(/\s+/).map(w => w[0]).join("").slice(0, 2).toUpperCase().replace(/[<>&]/g, "");
    const series = c.series.replace(/[<>&]/g, "");
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="400" viewBox="0 0 300 400">' +
      '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(' + h + ',70%,45%)"/>' +
      '<stop offset="1" stop-color="hsl(' + ((h + 50) % 360) + ',60%,20%)"/></linearGradient></defs>' +
      '<rect width="300" height="400" fill="url(#g)"/>' +
      '<text x="150" y="215" font-family="Arial Black,Arial,sans-serif" font-size="110" fill="#fff" text-anchor="middle">' + ini + '</text>' +
      '<text x="150" y="320" font-family="Arial,sans-serif" font-size="22" fill="#fff" text-anchor="middle">' + c.name.replace(/[<>&]/g, "") + '</text>' +
      '<text x="150" y="350" font-family="Arial,sans-serif" font-size="15" fill="#ffffffcc" text-anchor="middle">' + series + '</text></svg>';
    return "data:image/svg+xml;utf8," + encodeURIComponent(svg);
  }

  const characters = Object.entries(RAW).flatMap(([series, names]) =>
    names.map(name => ({ id: slug(name), name, series, avatar: "" })));

  let cache = {};
  try { cache = JSON.parse(localStorage.getItem(CACHE_KEY) || "{}"); } catch (e) { cache = {}; }
  const saveCache = () => { try { localStorage.setItem(CACHE_KEY, JSON.stringify(cache)); } catch (e) {} };
  characters.forEach(c => { c.avatar = cache[c.id] || fallback(c); });

  async function getJSON(url, opts, tries) {
    tries = tries || 3;
    for (let i = 0; i < tries; i++) {
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), 10000);
      try {
        const r = await fetch(url, Object.assign({}, opts, { signal: ctl.signal }));
        clearTimeout(t);
        if (r.status === 429) { await sleep((+r.headers.get("Retry-After") || 2) * 1000 + 500 * i); continue; }
        if (!r.ok) throw new Error("HTTP " + r.status);
        return await r.json();
      } catch (e) {
        clearTimeout(t);
        if (i === tries - 1) throw e;
        await sleep(1000 * (i + 1));
      }
    }
    throw new Error("Bị giới hạn tốc độ");
  }

  // AniList: lấy 10 kết quả, ưu tiên nhân vật có xuất hiện trong đúng series
  const AL_QUERY = "query($s:String){Page(perPage:10){characters(search:$s,sort:SEARCH_MATCH){image{large} media(perPage:6){nodes{title{romaji english}}}}}}";
  async function fromAniList(c) {
    const j = await getJSON("https://graphql.anilist.co", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify({ query: AL_QUERY, variables: { s: SEARCH[c.name] || c.name } })
    });
    const list = ((j.data && j.data.Page && j.data.Page.characters) || [])
      .filter(x => x.image && x.image.large && !/default/.test(x.image.large));
    const full = norm(c.series), first = norm(c.series.split(/[ :]/)[0]);
    let best = null, bestScore = 0;
    list.forEach(x => {
      const titles = x.media.nodes.flatMap(n => [norm(n.title.romaji), norm(n.title.english)]);
      const score = titles.some(t => t && t.includes(full)) ? 2 : titles.some(t => t && t.includes(first)) ? 1 : 0;
      if (score > bestScore) { bestScore = score; best = x; }
    });
    const pick = best || list[0];
    return pick ? pick.image.large : null;
  }

  // Jikan (MyAnimeList): dự phòng, chọn kết quả nhiều lượt yêu thích nhất
  async function fromJikan(c) {
    const j = await getJSON("https://api.jikan.moe/v4/characters?limit=5&order_by=favorites&sort=desc&q=" +
      encodeURIComponent(SEARCH[c.name] || c.name));
    const x = (j.data || []).find(d => d.images && d.images.jpg && d.images.jpg.image_url && !/questionmark/.test(d.images.jpg.image_url));
    return x ? x.images.jpg.image_url : null;
  }

  // Lấy URL ảnh của 1 nhân vật: AniList trước, lỗi hoặc không có thì Jikan; không được thì trả null
  async function fetchAvatar(c) {
    try { const u = await fromAniList(c); if (u) return u; } catch (e) {}
    try { const u = await fromJikan(c); if (u) return u; } catch (e) {}
    return null;
  }

  // Tải ảnh cho cả danh sách (tuần tự để không vượt giới hạn tốc độ của API)
  async function loadAvatars(o) {
    o = o || {};
    const list = o.list || characters, delay = o.delay == null ? 700 : o.delay;
    let done = 0;
    for (const c of list) {
      if (!o.force && cache[c.id]) c.avatar = cache[c.id];
      else {
        const u = await fetchAvatar(c);
        if (u) { cache[c.id] = u; c.avatar = u; saveCache(); }
        await sleep(delay);
      }
      if (o.onProgress) o.onProgress(++done, list.length, c);
    }
    return list;
  }

  // { "Goku": "https://...", ... } chỉ gồm nhân vật đã có ảnh thật
  function toImageMap() {
    const o = {};
    characters.forEach(c => { if (cache[c.id]) o[c.name] = cache[c.id]; });
    return o;
  }

  function clearCache() {
    cache = {};
    try { localStorage.removeItem(CACHE_KEY); } catch (e) {}
    characters.forEach(c => { c.avatar = fallback(c); });
  }

  const api = { characters, loadAvatars, fetchAvatar, fallback, toImageMap, clearCache };
  root.CharacterAvatars = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
