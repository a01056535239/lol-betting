import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getFirestore, doc, getDoc, setDoc, collection, getDocs, deleteDoc, query, orderBy, limit
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyCXjfmRGaiPHYDD9ZssBQ6ulAcTw1ayX4s",
  authDomain: "lol-betting.firebaseapp.com",
  projectId: "lol-betting",
  storageBucket: "lol-betting.firebasestorage.app",
  messagingSenderId: "993181316676",
  appId: "1:993181316676:web:faf38816550b4879676e11"
};

const ADMIN_PASSWORD = "guitar0!";

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

let currentMode = "solo";
let settings = { title: "솔랭 내기 전적판", startDate: "", endDate: "", mode: "solo" };
let players = [];
let logs = [];

// 17~23 랜덤 정수
function randomBaseScore() {
  return Math.floor(Math.random() * (23 - 17 + 1)) + 17;
}

// 타임스탬프를 "12/18 09:10" 형태로 변환
function formatDate(timestamp) {
  if (!timestamp) return "";
  const d = new Date(timestamp);
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const min = String(d.getMinutes()).padStart(2, "0");
  return `${mm}/${dd} ${hh}:${min}`;
}

// 점수 & 연승/연패 계산
function calculateMatchDelta(isWin, prevStreakType, prevStreakCount) {
  const base = randomBaseScore();
  let streakType = isWin ? "win" : "loss";
  let streakCount = (prevStreakType === streakType) ? prevStreakCount + 1 : 1;

  let bonus = 0;
  let total = 0;

  if (isWin) {
    if (streakCount >= 2) bonus = (streakCount - 1) * 3;
    total = base + bonus;
  } else {
    if (streakCount >= 2) bonus = -((streakCount - 1) * 1);
    total = -base + bonus;
  }

  return { base: isWin ? base : -base, bonus, total, streakType, streakCount };
}

async function loadData() {
  const sSnap = await getDoc(doc(db, "config", "settings"));
  if (sSnap.exists()) {
    settings = { ...settings, ...sSnap.data() };
    currentMode = settings.mode || "solo";
  }

  const pSnap = await getDocs(collection(db, "players"));
  players = pSnap.docs.map(d => ({ id: d.id, ...d.data() }));
  const activePuuids = new Set(players.map(p => p.puuid));

  const startMs = settings.startDate ? new Date(settings.startDate + "T00:00:00+09:00").getTime() : null;
  const endMs = settings.endDate ? new Date(settings.endDate + "T23:59:59+09:00").getTime() : null;

  const lSnap = await getDocs(query(collection(db, "matches"), orderBy("gameEndTimestamp", "desc"), limit(50)));
  logs = lSnap.docs
    .map(d => d.data())
    .filter(l => {
      if (l.puuid && !activePuuids.has(l.puuid)) return false;
      const ts = l.gameStartTimestamp ?? l.gameEndTimestamp;
      if (!ts) return false;
      if (startMs && ts < startMs) return false;
      if (endMs && ts > endMs) return false;
      return true;
    });

  render();
}

function render() {
  document.getElementById("titleText").textContent = settings.title || "솔랭 내기 전적판";
  document.getElementById("periodText").textContent =
    (settings.startDate && settings.endDate)
      ? `기간: ${settings.startDate} ~ ${settings.endDate} (솔로 랭크만 반영)`
      : "관리자 설정에서 기간을 지정해주세요.";

  document.getElementById("soloTab").classList.toggle("active", currentMode === "solo");
  document.getElementById("teamTab").classList.toggle("active", currentMode === "team");
  document.getElementById("boardTitle").textContent = currentMode === "solo" ? "개인전 순위표" : "팀전 순위표";

  const board = document.getElementById("leaderboard");
  board.innerHTML = "";

  if (currentMode === "solo") {
    const sorted = [...players].sort((a, b) => (b.score || 0) - (a.score || 0));
    sorted.forEach((p, idx) => {
      const streakBadge = (p.streakCount >= 2)
        ? `<span class="badge ${p.streakType}">${p.streakCount}${p.streakType === "win" ? "연승 🔥" : "연패 💀"}</span>`
        : "";
      const score = p.score || 0;
      board.innerHTML += `
        <div class="row">
          <div class="row-left">
            <div class="rank ${idx === 0 ? "top1" : ""}">${idx + 1}</div>
            <div>
              <div class="name">${p.gameName}#${p.tagLine} ${streakBadge}</div>
              <div class="meta">${p.wins || 0}승 ${p.losses || 0}패 ${p.team ? `· ${p.team}` : ""}</div>
            </div>
          </div>
          <div class="score ${score >= 0 ? "pos" : "neg"}">${score > 0 ? "+" : ""}${score}점</div>
        </div>
      `;
    });
    if (sorted.length === 0) board.innerHTML = `<p class="meta">등록된 참가자가 없습니다.</p>`;
  } else {
    const teamMap = {};
    players.forEach(p => {
      const t = p.team || "무소속";
      if (!teamMap[t]) teamMap[t] = { name: t, score: 0, wins: 0, losses: 0, members: [] };
      teamMap[t].score += (p.score || 0);
      teamMap[t].wins += (p.wins || 0);
      teamMap[t].losses += (p.losses || 0);
      teamMap[t].members.push(p.gameName);
    });
    const sortedTeams = Object.values(teamMap).sort((a, b) => b.score - a.score);
    sortedTeams.forEach((t, idx) => {
      board.innerHTML += `
        <div class="row">
          <div class="row-left">
            <div class="rank ${idx === 0 ? "top1" : ""}">${idx + 1}</div>
            <div>
              <div class="name">${t.name}</div>
              <div class="meta">${t.wins}승 ${t.losses}패 · 멤버: ${t.members.join(", ")}</div>
            </div>
          </div>
          <div class="score ${t.score >= 0 ? "pos" : "neg"}">${t.score > 0 ? "+" : ""}${t.score}점</div>
        </div>
      `;
    });
    if (sortedTeams.length === 0) board.innerHTML = `<p class="meta">팀 정보가 없습니다.</p>`;
  }

  // 로그 렌더링
  const logEl = document.getElementById("matchLogs");
  logEl.innerHTML = "";
  logs.forEach(l => {
    const bonusText = l.bonus !== 0 ? ` / ${l.streakCount}${l.win ? "연승" : "연패"} ${l.bonus > 0 ? "+" : ""}${l.bonus}` : "";
    const dateText = formatDate(l.gameStartTimestamp || l.gameEndTimestamp);
    logEl.innerHTML += `
      <li class="log-item">
        <span>
          <span class="meta" style="margin-right:6px;">[${dateText}]</span>
          <strong>${l.playerName}</strong> · ${l.championName} (${l.kills}/${l.deaths}/${l.assists})
          <span class="${l.win ? "win-text" : "loss-text"}">${l.win ? "승리" : "패배"}</span>
        </span>
        <span class="${l.total >= 0 ? "win-text" : "loss-text"}">
          기본 ${l.base > 0 ? "+" : ""}${l.base}${bonusText} = <strong>${l.total > 0 ? "+" : ""}${l.total}점</strong>
        </span>
      </li>
    `;
  });
  if (logs.length === 0) logEl.innerHTML = `<li class="meta">아직 정산된 솔랭 경기가 없습니다.</li>`;

  // 관리자 목록
  const adminList = document.getElementById("adminPlayerList");
  adminList.innerHTML = "";
  players.forEach(p => {
    const div = document.createElement("div");
    div.className = "admin-item";
    div.innerHTML = `<span>${p.gameName}#${p.tagLine} (${p.team || "무소속"})</span>`;
    const delBtn = document.createElement("button");
    delBtn.className = "btn danger";
    delBtn.textContent = "삭제";
    delBtn.onclick = async () => {
      await deleteDoc(doc(db, "players", p.id));
      await loadData();
    };
    div.appendChild(delBtn);
    adminList.appendChild(div);
  });
}

// 실시간 전적 갱신
async function refreshMatches() {
  const btn = document.getElementById("refreshBtn");
  const status = document.getElementById("statusMsg");
  btn.disabled = true;
  status.textContent = "전적 조회 중...";

  const startMs = settings.startDate ? new Date(settings.startDate + "T00:00:00+09:00").getTime() : null;
  const endMs = settings.endDate ? new Date(settings.endDate + "T23:59:59+09:00").getTime() : null;

  let newCount = 0;

  try {
    for (const p of players) {
      const url = `/api/riot?action=matches&puuid=${p.puuid}`;
      const res = await fetch(url);
      if (!res.ok) continue;
      const matches = await res.json();

      let updated = false;
      let { score = 0, wins = 0, losses = 0, streakType = "", streakCount = 0 } = p;

      for (const m of matches) {
        if (startMs && m.gameStartTimestamp < startMs) continue;
        if (endMs && m.gameStartTimestamp > endMs) continue;

        const matchDocId = `${p.puuid}_${m.matchId}`;
        const mRef = doc(db, "matches", matchDocId);
        const mSnap = await getDoc(mRef);
        if (mSnap.exists()) continue;

        const result = calculateMatchDelta(m.win, streakType, streakCount);
        score += result.total;
        if (m.win) wins++; else losses++;
        streakType = result.streakType;
        streakCount = result.streakCount;
        updated = true;
        newCount++;

        await setDoc(mRef, {
          playerName: p.gameName,
          puuid: p.puuid,
          matchId: m.matchId,
          gameStartTimestamp: m.gameStartTimestamp,
          gameEndTimestamp: m.gameEndTimestamp,
          championName: m.championName,
          kills: m.kills, deaths: m.deaths, assists: m.assists,
          win: m.win,
          ...result
        });
      }

      if (updated) {
        await setDoc(doc(db, "players", p.id), {
          ...p, score, wins, losses, streakType, streakCount
        });
      }
    }
    status.textContent = newCount > 0 ? `새 경기 ${newCount}건 반영 완료!` : "새로 끝난 경기가 없습니다.";
    await loadData();
  } catch (e) {
    status.textContent = "갱신 실패: " + e.message;
  } finally {
    btn.disabled = false;
  }
}

// 이벤트 연결
document.getElementById("refreshBtn").onclick = refreshMatches;
document.getElementById("soloTab").onclick = () => { currentMode = "solo"; render(); };
document.getElementById("teamTab").onclick = () => { currentMode = "team"; render(); };

const modal = document.getElementById("adminModal");
document.getElementById("adminBtn").onclick = () => {
  modal.classList.remove("hidden");
  document.getElementById("setTitle").value = settings.title || "";
  document.getElementById("setStart").value = settings.startDate || "";
  document.getElementById("setEnd").value = settings.endDate || "";
  document.getElementById("setMode").value = settings.mode || "solo";
};
document.getElementById("closeAdmin").onclick = () => modal.classList.add("hidden");

document.getElementById("unlockBtn").onclick = () => {
  if (document.getElementById("adminPw").value === ADMIN_PASSWORD) {
    document.getElementById("adminLock").classList.add("hidden");
    document.getElementById("adminPanel").classList.remove("hidden");
  } else {
    alert("비밀번호가 틀렸습니다.");
  }
};

document.getElementById("saveSettingsBtn").onclick = async () => {
  settings = {
    title: document.getElementById("setTitle").value.trim() || "솔랭 내기 전적판",
    startDate: document.getElementById("setStart").value,
    endDate: document.getElementById("setEnd").value,
    mode: document.getElementById("setMode").value
  };
  await setDoc(doc(db, "config", "settings"), settings);
  currentMode = settings.mode;
  alert("설정이 저장되었습니다.");
  render();
};

document.getElementById("addPlayerBtn").onclick = async () => {
  const gameName = document.getElementById("addName").value.trim();
  const tagLine = document.getElementById("addTag").value.trim();
  const team = document.getElementById("addTeam").value.trim();
  if (!gameName || !tagLine) return alert("닉네임과 태그를 입력하세요.");

  const res = await fetch(`/api/riot?action=account&gameName=${encodeURIComponent(gameName)}&tagLine=${encodeURIComponent(tagLine)}`);
  const data = await res.json();
  if (!res.ok) return alert("라이엇 계정 조회 실패: " + (data.status?.message || data.error));

  await setDoc(doc(db, "players", data.puuid), {
    puuid: data.puuid,
    gameName: data.gameName,
    tagLine: data.tagLine,
    team,
    score: 0,
    wins: 0,
    losses: 0,
    streakType: "",
    streakCount: 0
  });

  document.getElementById("addName").value = "";
  document.getElementById("addTag").value = "";
  document.getElementById("addTeam").value = "";
  alert(`${data.gameName}#${data.tagLine} 등록 완료!`);
  await loadData();
};

loadData();