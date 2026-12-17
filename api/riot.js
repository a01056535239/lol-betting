export default async function handler(req, res) {
  const API_KEY = process.env.RIOT_API_KEY;
  if (!API_KEY) {
    return res.status(500).json({ error: 'Vercel 환경변수에 RIOT_API_KEY가 없습니다.' });
  }

  const { action, gameName, tagLine, puuid, startTime, endTime } = req.query;
  const headers = { 'X-Riot-Token': API_KEY };

  try {
    // 1. 닉네임#태그로 PUUID 조회
    if (action === 'account') {
      const url = `https://asia.api.riotgames.com/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(gameName)}/${encodeURIComponent(tagLine)}`;
      const response = await fetch(url, { headers });
      const data = await response.json();
      if (!response.ok) return res.status(response.status).json(data);
      return res.status(200).json(data);
    }

    // 2. 기간 내 솔로랭크(420) 경기 목록 & 상세 결과 조회
    if (action === 'matches') {
      const params = new URLSearchParams({ queue: '420', count: '20' });
      if (startTime) params.append('startTime', startTime);
      if (endTime) params.append('endTime', endTime);

      const listUrl = `https://asia.api.riotgames.com/lol/match/v5/matches/by-puuid/${puuid}/ids?${params.toString()}`;
      const listRes = await fetch(listUrl, { headers });
      const matchIds = await listRes.json();
      if (!listRes.ok) return res.status(listRes.status).json(matchIds);

      // 최신 10경기까지만 상세 조회 (API 호출 제한 방지)
      const targetIds = matchIds.slice(0, 10);
      const details = [];

      for (const id of targetIds) {
        const matchRes = await fetch(`https://asia.api.riotgames.com/lol/match/v5/matches/${id}`, { headers });
        if (!matchRes.ok) continue;
        const matchData = await matchRes.json();
        const participant = matchData.info.participants.find(p => p.puuid === puuid);
        if (!participant) continue;

        details.push({
          matchId: id,
          gameEndTimestamp: matchData.info.gameEndTimestamp,
          win: participant.win,
          championName: participant.championName,
          kills: participant.kills,
          deaths: participant.deaths,
          assists: participant.assists,
          queueId: matchData.info.queueId
        });
      }

      // 오래된 경기부터 순서대로 정렬 (연승/연패 계산용)
      details.sort((a, b) => a.gameEndTimestamp - b.gameEndTimestamp);
      return res.status(200).json(details);
    }

    return res.status(400).json({ error: '잘못된 action 요청입니다.' });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}