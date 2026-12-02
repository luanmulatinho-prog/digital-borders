const path = require("path");
const http = require("http");
const express = require("express");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: "*" }
});

const PORT = process.env.PORT || 3000;

app.use(express.static(path.join(__dirname, "public")));

app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

const AI_PROFILES = [
  { id: "IA 1", grantChance: 0.5, declareChance: 0.0 },
  { id: "IA 2", grantChance: 0.5, declareChance: 0.05 },
  { id: "IA 3", grantChance: 0.5, declareChance: 0.1 },
  { id: "IA 4", grantChance: 0.5, declareChance: 0.15 },
  { id: "IA 5", grantChance: 0.5, declareChance: 0.2 },
  { id: "IA 6", grantChance: 0.2, declareChance: 0.0 },
  { id: "IA 7", grantChance: 0.2, declareChance: 0.05 },
  { id: "IA 8", grantChance: 0.2, declareChance: 0.1 },
  { id: "IA 9", grantChance: 0.2, declareChance: 0.15 },
  { id: "IA 10", grantChance: 0.2, declareChance: 0.2 },
  { id: "IA 11", grantChance: 0.8, declareChance: 0.0 },
  { id: "IA 12", grantChance: 0.8, declareChance: 0.05 },
  { id: "IA 13", grantChance: 0.8, declareChance: 0.1 },
  { id: "IA 14", grantChance: 0.8, declareChance: 0.15 },
  { id: "IA 15", grantChance: 0.8, declareChance: 0.2 }
];

const AI_NAMES = [
  "NODE-VEX", "SYNTH-09", "CORE-NULL", "AETHER-7", "KRONOS-X",
  "DELTA-AI", "OPTIC-4", "CIPHER-12", "VECTOR-Z", "OMEGA-3",
  "PULSE-88", "ECHO-01", "STRATA-6", "NEXUS-B", "LOGIC-19",
  "HELIX-5", "TITAN-AI", "QUANT-02", "VORTEX-9", "PROXY-11"
];

const rooms = new Map();

function generateRoomCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 6; i++) {
    if (i === 3) code += "-";
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

function shuffleArray(list) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function buildAiAnswer(aiName, question) {
  const replies = [
    `[${aiName}] Sequência lógica concluída. Resposta alinhada ao protocolo.`,
    `[${aiName}] Processamento estável para "${question.slice(0, 32)}". Sem desvios.`,
    `[${aiName}] Verificação de integridade ok: execução direta sem ruído.`,
    `[${aiName}] Parâmetros nominais registrados para análise da fronteira.`
  ];
  return replies[Math.floor(Math.random() * replies.length)];
}

function clearTimers(room) {
  if (room.intervalId) {
    clearInterval(room.intervalId);
    room.intervalId = null;
  }
  if (room.timeoutId) {
    clearTimeout(room.timeoutId);
    room.timeoutId = null;
  }
}

function syncRoom(room) {
  for (const client of room.lobbyClients) {
    const sock = io.sockets.sockets.get(client.socketId);
    if (!sock) continue;
    sock.emit("lobby_state", {
      code: room.code,
      hostId: room.hostId,
      yourId: client.id,
      phase: room.phase,
      players: room.lobbyClients.map((c) => ({
        id: c.id,
        name: c.name,
        isHost: c.id === room.hostId
      }))
    });
  }

  if (room.phase === "lobby") return;

  const publicParticipants = room.participants.map((p) => ({
    id: p.id,
    name: p.name,
    isAI: p.isAI,
    declaredHuman: p.declaredHuman,
    suspected: p.suspected,
    hasActedInRoute: p.hasActedInRoute,
    usedConsult: p.usedConsult,
    usedDeclare: p.usedDeclare,
    hasRequestedAccess: p.hasRequestedAccess,
    decidedRequest: p.decidedRequest
  }));

  for (const p of room.participants) {
    if (p.isAI || !p.socketId) continue;
    const sock = io.sockets.sockets.get(p.socketId);
    if (!sock) continue;

    sock.emit("room_state", {
      code: room.code,
      phase: room.phase,
      hostId: room.hostId,
      roundIndex: room.roundIndex,
      totalRounds: room.participants.length,
      agentId: room.agentId,
      agentActivity: room.agentActivity,
      timerSeconds: room.timerSeconds,
      questionText: room.questionText,
      questionAskedBy: room.questionAskedBy,
      questionAnswers: room.questionAnswers,
      participants: publicParticipants,
      me: {
        id: p.id,
        name: p.name,
        role: p.role,
        points: p.points,
        hasActedInRoute: p.hasActedInRoute,
        usedConsult: p.usedConsult,
        usedDeclare: p.usedDeclare,
        hasRequestedAccess: p.hasRequestedAccess,
        decidedRequest: p.decidedRequest,
        centralReport: p.centralReport
      },
      inspection:
        room.phase === "inspection"
          ? {
              agentId: room.agentId,
              currentRequesterId: room.inspectionQueue[room.inspectionIndex] || null,
              queue: room.inspectionQueue,
              results: room.inspectionResults
            }
          : null,
      finalResults: room.phase === "finished" ? room.finalResults : null
    });
  }
}

function enterRoutePhase(room) {
  clearTimers(room);
  room.phase = "route";
  room.questionText = null;
  room.questionAskedBy = null;
  room.questionAnswers = [];

  const agent = room.participants[room.roundIndex];
  room.agentId = agent ? agent.id : null;
  room.agentActivity = `Rodada ${room.roundIndex + 1} de ${room.participants.length} — Agente escalado: ${agent ? agent.name : "---"}.`;

  for (const p of room.participants) {
    p.hasActedInRoute = false;
    p.hasRequestedAccess = false;
    p.decidedRequest = false;
  }

  for (const p of room.participants) {
    if (!p.isAI) continue;
    if (!p.usedDeclare && Math.random() < p.aiProfile.declareChance) {
      p.declaredHuman = true;
      p.usedDeclare = true;
      p.hasActedInRoute = true;
    }
  }

  const isFirstOrLast =
    room.roundIndex === 0 || room.roundIndex === room.participants.length - 1;

  if (agent && agent.isAI && isFirstOrLast) {
    const prompts = [
      "Qual foi a decisão mais arriscada antes de chegar a esta borda?",
      "Se tivesse que sacrificar seu registro ou sua rota, qual escolheria?",
      "O que separa uma resposta calculada de uma reação humana?"
    ];
    const selectedQuestion = prompts[room.roundIndex % prompts.length];
    beginGeneralQuestion(room, agent, selectedQuestion);
    return;
  }

  syncRoom(room);
}

function beginGeneralQuestion(room, asker, questionText) {
  clearTimers(room);
  room.phase = "question";
  room.questionText = questionText;
  room.questionAskedBy = asker ? asker.name : "Agente";
  room.questionAnswers = [];
  room.timerSeconds = 60;
  room.agentActivity = `Disparou uma PERGUNTA GERAL (60 segundos para respostas).`;

  for (const p of room.participants) {
    if (p.isAI) {
      room.questionAnswers.push({
        participantId: p.id,
        name: p.name,
        answer: buildAiAnswer(p.name, questionText)
      });
    }
  }

  syncRoom(room);

  room.intervalId = setInterval(() => {
    room.timerSeconds -= 1;
    if (room.timerSeconds <= 0) {
      clearTimers(room);
      for (const p of room.participants) {
        if (!room.questionAnswers.some((a) => a.participantId === p.id)) {
          room.questionAnswers.push({
            participantId: p.id,
            name: p.name,
            answer: "(Tempo esgotado sem resposta)"
          });
        }
      }
      room.phase = "answers_board";
      room.agentActivity = "Mural de Respostas aberto. Aguardando o Host avançar.";
      syncRoom(room);
    } else {
      syncRoom(room);
    }
  }, 1000);
}

function beginAgentAnnouncement(room) {
  clearTimers(room);
  room.phase = "announce";
  room.timerSeconds = 5;
  const agent = room.participants[room.roundIndex];
  room.agentId = agent.id;
  room.agentActivity = `Assumindo o controle da fronteira (${agent.name}).`;
  syncRoom(room);

  room.intervalId = setInterval(() => {
    room.timerSeconds -= 1;
    if (room.timerSeconds <= 0) {
      clearTimers(room);
      beginRequestPhase(room);
    } else {
      syncRoom(room);
    }
  }, 1000);
}

function beginRequestPhase(room) {
  clearTimers(room);
  room.phase = "request";
  room.timerSeconds = 30;
  const agent = room.participants[room.roundIndex];
  room.agentActivity = `Na cabine aguardando solicitações de acesso (30s).`;

  for (const p of room.participants) {
    if (p.id === agent.id) continue;
    if (p.isAI) {
      p.hasRequestedAccess = Math.random() < p.aiRequestChance;
      p.decidedRequest = true;
    }
  }

  syncRoom(room);

  room.intervalId = setInterval(() => {
    room.timerSeconds -= 1;
    const allDone = room.participants
      .filter((p) => p.id !== agent.id)
      .every((p) => p.decidedRequest);

    if (room.timerSeconds <= 0 || allDone) {
      clearTimers(room);
      beginInspectionPhase(room);
    } else {
      syncRoom(room);
    }
  }, 1000);
}

function beginInspectionPhase(room) {
  clearTimers(room);
  const agent = room.participants[room.roundIndex];
  const requesters = room.participants.filter(
    (p) => p.id !== agent.id && p.hasRequestedAccess
  );

  room.inspectionQueue = requesters.map((r) => r.id);
  room.inspectionIndex = 0;
  room.inspectionResults = [];
  room.agentSessionStats = { hits: 0, errors: 0 };
  room.phase = "inspection";

  if (room.inspectionQueue.length === 0) {
    room.agentActivity = `${agent.name} não recebeu solicitações de acesso nesta rodada.`;
    syncRoom(room);
    room.timeoutId = setTimeout(() => {
      endRound(room);
    }, 2200);
    return;
  }

  inspectCurrentTarget(room);
}

function inspectCurrentTarget(room) {
  clearTimers(room);
  const agent = room.participants[room.roundIndex];
  const targetId = room.inspectionQueue[room.inspectionIndex];
  const target = room.participants.find((p) => p.id === targetId);

  if (!target) {
    nextTargetOrEndRound(room);
    return;
  }

  room.timerSeconds = 30;
  room.agentActivity = `Inspecionando ${target.name} (${room.inspectionIndex + 1}/${room.inspectionQueue.length}) — até 30s.`;
  syncRoom(room);

  if (agent.isAI) {
    room.timeoutId = setTimeout(() => {
      const granted = Math.random() < agent.aiProfile.grantChance;
      resolveDecision(room, agent, target, granted, false);
    }, 1300);
  }

  room.intervalId = setInterval(() => {
    room.timerSeconds -= 1;
    if (room.timerSeconds <= 0) {
      clearTimers(room);
      if (!agent.isAI) {
        resolveDecision(room, agent, target, false, true);
      }
    } else {
      syncRoom(room);
    }
  }, 1000);
}

function resolveDecision(room, agent, target, granted, timedOut) {
  clearTimers(room);

  const shouldGrant = target.isAI === true;
  const isCorrect = !timedOut && granted === shouldGrant;

  if (isCorrect) {
    room.agentSessionStats.hits += 1;
    if (!agent.isAI) {
      agent.points += 3;
    }
  } else {
    room.agentSessionStats.errors += 1;
  }

  if ((granted || timedOut) && !agent.isAI && !target.isAI) {
    target.points += 1;
  }

  const label = timedOut
    ? "TEMPO ESGOTADO (ERRO)"
    : granted
    ? "ACESSO CONCEDIDO"
    : "ACESSO NEGADO";

  room.inspectionResults.push({
    targetId: target.id,
    targetName: target.name,
    statusLabel: label,
    timedOut
  });

  room.agentActivity = `${agent.name} decidiu ${label} para ${target.name}.`;
  syncRoom(room);

  room.timeoutId = setTimeout(() => {
    nextTargetOrEndRound(room);
  }, 1200);
}

function nextTargetOrEndRound(room) {
  clearTimers(room);
  room.inspectionIndex += 1;
  if (room.inspectionIndex < room.inspectionQueue.length) {
    inspectCurrentTarget(room);
  } else {
    endRound(room);
  }
}

function endRound(room) {
  clearTimers(room);
  const agent = room.participants[room.roundIndex];

  if (agent && !agent.isAI) {
    agent.centralReport = {
      round: room.roundIndex + 1,
      hits: room.agentSessionStats.hits,
      errors: room.agentSessionStats.errors,
      pointsEarned: room.agentSessionStats.hits * 3
    };
    room.phase = "central_report";
    room.agentActivity = `Recebendo Relatório da Central após sua inspeção.`;
    syncRoom(room);
    return;
  }

  advanceRound(room);
}

function advanceRound(room) {
  clearTimers(room);
  room.roundIndex += 1;

  if (room.roundIndex >= room.participants.length) {
    room.phase = "finished";
    room.agentActivity = "Todas as rodadas foram concluídas.";
    const ranked = [...room.participants].sort((a, b) => b.points - a.points);
    room.finalResults = {
      winner: ranked[0]
        ? { name: ranked[0].name, role: ranked[0].role, points: ranked[0].points }
        : null,
      ranking: ranked.map((p, idx) => ({
        position: idx + 1,
        id: p.id,
        name: p.name,
        isAI: p.isAI,
        role: p.role,
        aiModel: p.aiProfile ? p.aiProfile.id : null,
        points: p.points
      }))
    };
    syncRoom(room);
    return;
  }

  enterRoutePhase(room);
}

io.on("connection", (socket) => {
  socket.on("create_room", ({ name }) => {
    const cleanName = (name || "").trim();
    if (!cleanName) {
      return socket.emit("error_msg", "Digite seu nome antes de criar a sala.");
    }

    let code = generateRoomCode();
    while (rooms.has(code)) code = generateRoomCode();

    const playerId = "P_" + Math.random().toString(36).slice(2, 8);
    const room = {
      code,
      hostId: playerId,
      phase: "lobby",
      lobbyClients: [{ id: playerId, name: cleanName, socketId: socket.id }],
      participants: [],
      roundIndex: 0,
      agentId: null,
      agentActivity: "",
      timerSeconds: 0,
      questionText: null,
      questionAskedBy: null,
      questionAnswers: [],
      inspectionQueue: [],
      inspectionIndex: 0,
      inspectionResults: [],
      agentSessionStats: { hits: 0, errors: 0 },
      finalResults: null,
      intervalId: null,
      timeoutId: null
    };

    rooms.set(code, room);
    socket.data.roomCode = code;
    socket.data.playerId = playerId;
    socket.join(code);
    syncRoom(room);
  });

  socket.on("join_room", ({ name, code }) => {
    const cleanName = (name || "").trim();
    const cleanCode = (code || "").trim().toUpperCase();
    if (!cleanName) {
      return socket.emit("error_msg", "Digite seu nome antes de entrar na sala.");
    }

    const room = rooms.get(cleanCode);
    if (!room) {
      return socket.emit("error_msg", "Sala não encontrada.");
    }
    if (room.phase !== "lobby") {
      return socket.emit("error_msg", "A partida já começou nesta sala.");
    }

    const playerId = "P_" + Math.random().toString(36).slice(2, 8);
    room.lobbyClients.push({ id: playerId, name: cleanName, socketId: socket.id });
    socket.data.roomCode = cleanCode;
    socket.data.playerId = playerId;
    socket.join(cleanCode);
    syncRoom(room);
  });

  socket.on("start_inspection", () => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || room.phase !== "lobby") return;
    if (socket.data.playerId !== room.hostId) return;

    const humans = room.lobbyClients.map((c) => ({
      id: c.id,
      socketId: c.socketId,
      name: c.name,
      isAI: false,
      role: "HUMANO",
      aiProfile: null,
      aiRequestChance: null,
      points: 0,
      declaredHuman: false,
      suspected: false,
      hasActedInRoute: false,
      usedConsult: false,
      usedDeclare: false,
      hasRequestedAccess: false,
      decidedRequest: false,
      centralReport: null
    }));

    const aiNamesShuffled = shuffleArray(AI_NAMES);
    const ais = [];

    for (let i = 0; i < humans.length; i++) {
      const profile = AI_PROFILES[Math.floor(Math.random() * AI_PROFILES.length)];
      const fixedRequestChance = Number((0.25 + Math.random() * 0.55).toFixed(2));
      ais.push({
        id: "AI_" + (i + 1) + "_" + Math.random().toString(36).slice(2, 5),
        socketId: null,
        name: aiNamesShuffled[i] || `BOT-${i + 1}`,
        isAI: true,
        role: "IA",
        aiProfile: profile,
        aiRequestChance: fixedRequestChance,
        points: 0,
        declaredHuman: false,
        suspected: false,
        hasActedInRoute: false,
        usedConsult: false,
        usedDeclare: false,
        hasRequestedAccess: false,
        decidedRequest: false,
        centralReport: null
      });
    }

    room.participants = shuffleArray([...humans, ...ais]);
    room.roundIndex = 0;
    enterRoutePhase(room);
  });

  socket.on("route_action", ({ action, targetId, question }) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || room.phase !== "route") return;

    const actor = room.participants.find((p) => p.id === socket.data.playerId);
    if (!actor || actor.isAI || actor.hasActedInRoute) return;

    if (action === "question") {
      const isFirstOrLast =
        room.roundIndex === 0 || room.roundIndex === room.participants.length - 1;
      if (actor.id !== room.agentId || !isFirstOrLast) {
        return socket.emit("error_msg", "Apenas o 1º ou o último Agente podem enviar Pergunta Geral.");
      }
      const cleanQuestion = (question || "").trim();
      if (!cleanQuestion) {
        return socket.emit("error_msg", "Escreva uma pergunta antes de enviar.");
      }
      actor.hasActedInRoute = true;
      beginGeneralQuestion(room, actor, cleanQuestion);
      return;
    }

    if (action === "suspect") {
      const target = room.participants.find((p) => p.id === targetId);
      if (!target) return;
      target.suspected = true;
      actor.hasActedInRoute = true;
      room.agentActivity = `Fase de rota em andamento (${actor.name} usou uma ação).`;
      syncRoom(room);
      return;
    }

    if (action === "consult") {
      if (actor.usedConsult) {
        return socket.emit("error_msg", "Você já usou Consultar Central nesta partida.");
      }
      const target = room.participants.find((p) => p.id === targetId);
      if (!target) return;
      actor.usedConsult = true;
      actor.hasActedInRoute = true;
      const sock = io.sockets.sockets.get(actor.socketId);
      if (sock) {
        sock.emit("consult_result", {
          targetName: target.name,
          role: target.role
        });
      }
      syncRoom(room);
      return;
    }

    if (action === "declare_human") {
      if (actor.usedDeclare) {
        return socket.emit("error_msg", "Você já usou Declarar Humanidade nesta partida.");
      }
      actor.usedDeclare = true;
      actor.declaredHuman = true;
      actor.hasActedInRoute = true;
      room.agentActivity = `Fase de rota em andamento (${actor.name} usou uma ação).`;
      syncRoom(room);
    }
  });

  socket.on("submit_question_answer", ({ answer }) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || room.phase !== "question") return;
    const actor = room.participants.find((p) => p.id === socket.data.playerId);
    if (!actor || actor.isAI) return;

    if (room.questionAnswers.some((a) => a.participantId === actor.id)) return;

    room.questionAnswers.push({
      participantId: actor.id,
      name: actor.name,
      answer: (answer || "").trim() || "(Sem resposta)"
    });

    const everyoneAnswered = room.participants.every((p) =>
      room.questionAnswers.some((a) => a.participantId === p.id)
    );

    if (everyoneAnswered) {
      clearTimers(room);
      room.phase = "answers_board";
      room.agentActivity = "Mural de Respostas liberado. Aguardando o Host avançar.";
    }

    syncRoom(room);
  });

  socket.on("host_advance_from_route", () => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || socket.data.playerId !== room.hostId) return;
    if (room.phase === "route" || room.phase === "answers_board") {
      beginAgentAnnouncement(room);
    }
  });

  socket.on("request_access_choice", ({ wantsAccess }) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || room.phase !== "request") return;
    const actor = room.participants.find((p) => p.id === socket.data.playerId);
    if (!actor || actor.isAI || actor.id === room.agentId) return;

    actor.hasRequestedAccess = Boolean(wantsAccess);
    actor.decidedRequest = true;

    const agent = room.participants[room.roundIndex];
    const allDecided = room.participants
      .filter((p) => p.id !== agent.id)
      .every((p) => p.decidedRequest);

    if (allDecided) {
      clearTimers(room);
      beginInspectionPhase(room);
    } else {
      syncRoom(room);
    }
  });

  socket.on("agent_decide", ({ grant }) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || room.phase !== "inspection") return;

    const agent = room.participants[room.roundIndex];
    if (!agent || agent.id !== socket.data.playerId || agent.isAI) return;

    const targetId = room.inspectionQueue[room.inspectionIndex];
    const target = room.participants.find((p) => p.id === targetId);
    if (!target) return;

    resolveDecision(room, agent, target, Boolean(grant), false);
  });

  socket.on("ack_central_report", () => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || room.phase !== "central_report") return;
    const agent = room.participants[room.roundIndex];
    if (!agent || agent.id !== socket.data.playerId) return;
    advanceRound(room);
  });

  socket.on("disconnect", () => {
    const code = socket.data.roomCode;
    const playerId = socket.data.playerId;
    if (!code || !rooms.has(code)) return;

    const room = rooms.get(code);
    if (room.phase === "lobby") {
      room.lobbyClients = room.lobbyClients.filter((c) => c.id !== playerId);
      if (room.lobbyClients.length === 0) {
        clearTimers(room);
        rooms.delete(code);
        return;
      }
      if (room.hostId === playerId) {
        room.hostId = room.lobbyClients[0].id;
      }
      syncRoom(room);
    }
  });
});

server.listen(PORT, () => {
  console.log(`Digital Borders rodando na porta ${PORT}`);
});
