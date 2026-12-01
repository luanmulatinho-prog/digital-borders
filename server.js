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

function generateCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 6; i++) {
    if (i === 3) code += "-";
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function generateAiAnswer(aiName, question) {
  const templates = [
    `Protocolo ${aiName} validado. Resposta determinística enviada ao setor.`,
    `Sem anomalia detectada em ${aiName}. Parâmetros estáveis para "${question.slice(0, 28)}".`,
    `Verificação concluída por ${aiName}: execução direta sem hesitação.`,
    `Registro ${aiName}: coerência mantida em 99.4% durante a consulta.`
  ];
  return templates[Math.floor(Math.random() * templates.length)];
}

function emitRoomState(room) {
  const participantsPublic = room.participants.map((p) => ({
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
      questionAnswers: room.questionAnswers,
      questionAskedBy: room.questionAskedBy,
      participants: participantsPublic,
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
      inspection: room.phase === "inspection" ? {
        agentId: room.agentId,
        currentRequesterId: room.inspectionQueue[room.inspectionIndex] || null,
        queue: room.inspectionQueue,
        results: room.inspectionResults
      } : null,
      finalResults: room.phase === "finished" ? room.finalResults : null
    });
  }

  // Envia também estado do lobby para sockets ainda no lobby que entraram na sala
  for (const client of room.lobbyClients) {
    const sock = io.sockets.sockets.get(client.socketId);
    if (sock) {
      sock.emit("lobby_state", {
        code: room.code,
        hostId: room.hostId,
        phase: room.phase,
        players: room.lobbyClients.map((c) => ({
          id: c.id,
          name: c.name,
          isHost: c.id === room.hostId
        }))
      });
    }
  }
}

function clearRoomTimers(room) {
  if (room.intervalId) {
    clearInterval(room.intervalId);
    room.intervalId = null;
  }
  if (room.timeoutId) {
    clearTimeout(room.timeoutId);
    room.timeoutId = null;
  }
}

function startRoutePhase(room) {
  clearRoomTimers(room);
  room.phase = "route";
  room.questionText = null;
  room.questionAnswers = [];
  room.questionAskedBy = null;
  room.agentActivity = "Preparando rota e avaliando ações da rodada.";

  const agent = room.participants[room.roundIndex];
  room.agentId = agent ? agent.id : null;

  for (const p of room.participants) {
    p.hasActedInRoute = false;
    p.hasRequestedAccess = false;
    p.decidedRequest = false;
  }

  // IAs executam suas regras na Fase de Rota
  for (const p of room.participants) {
    if (!p.isAI) continue;

    if (!p.usedDeclare && Math.random() < p.aiProfile.declareChance) {
      p.declaredHuman = true;
      p.usedDeclare = true;
      p.hasActedInRoute = true;
      room.logs.unshift({
        time: new Date().toLocaleTimeString("pt-BR"),
        text: `${p.name} declarou HUMANIDADE na Fase de Rota.`
      });
    }
  }

  // Se a IA for o 1º ou o último Agente, sempre dispara uma Pergunta Geral
  const isFirstOrLastAgent =
    room.roundIndex === 0 || room.roundIndex === room.participants.length - 1;

  if (agent && agent.isAI && isFirstOrLastAgent) {
    const defaultQuestions = [
      "Qual foi a decisão mais arriscada que você tomou antes desta fronteira?",
      "Se tivesse que escolher entre proteger seu código ou seu histórico, qual escolheria?",
      "O que diferencia uma execução precisa de um instinto humano?"
    ];
    const q = defaultQuestions[room.roundIndex % defaultQuestions.length];
    triggerGeneralQuestion(room, agent, q);
    return;
  }

  emitRoomState(room);
}

function triggerGeneralQuestion(room, asker, questionText) {
  clearRoomTimers(room);
  room.phase = "question";
  room.questionText = questionText;
  room.questionAskedBy = asker ? asker.name : "Agente";
  room.questionAnswers = [];
  room.timerSeconds = 60;
  room.agentActivity = `Ativou a PERGUNTA GERAL (60s para respostas).`;

  // IAs sempre respondem às perguntas
  for (const p of room.participants) {
    if (p.isAI) {
      room.questionAnswers.push({
        participantId: p.id,
        name: p.name,
        answer: generateAiAnswer(p.name, questionText)
      });
    }
  }

  emitRoomState(room);

  room.intervalId = setInterval(() => {
    room.timerSeconds -= 1;
    if (room.timerSeconds <= 0) {
      clearRoomTimers(room);
      // Preenche resposta automática caso algum humano não tenha respondido
      for (const p of room.participants) {
        if (!room.questionAnswers.some((a) => a.participantId === p.id)) {
          room.questionAnswers.push({
            participantId: p.id,
            name: p.name,
            answer: "(Sem resposta dentro do prazo de 60s)"
          });
        }
      }
      room.phase = "answers_board";
      room.agentActivity = "Aguardando o Host avançar do Mural de Respostas para a rodada.";
      emitRoomState(room);
    } else {
      emitRoomState(room);
    }
  }, 1000);
}

function startAgentAnnouncement(room) {
  clearRoomTimers(room);
  room.phase = "announce";
  room.timerSeconds = 5;
  const agent = room.participants[room.roundIndex];
  room.agentId = agent.id;
  room.agentActivity = `Assumindo o posto de Agente de Controle.`;
  emitRoomState(room);

  room.intervalId = setInterval(() => {
    room.timerSeconds -= 1;
    if (room.timerSeconds <= 0) {
      clearRoomTimers(room);
      startRequestPhase(room);
    } else {
      emitRoomState(room);
    }
  }, 1000);
}

function startRequestPhase(room) {
  clearRoomTimers(room);
  room.phase = "request";
  room.timerSeconds = 30;
  const agent = room.participants[room.roundIndex];
  room.agentActivity = `Na cabine aguardando os pedidos de acesso (30s).`;

  // IAs decidem com base na chance fixa sorteada no início da partida
  for (const p of room.participants) {
    if (p.id === agent.id) continue;
    if (p.isAI) {
      p.hasRequestedAccess = Math.random() < p.aiRequestChance;
      p.decidedRequest = true;
    }
  }

  emitRoomState(room);

  room.intervalId = setInterval(() => {
    room.timerSeconds -= 1;
    const allNonAgentsDecided = room.participants
      .filter((p) => p.id !== agent.id)
      .every((p) => p.decidedRequest);

    if (room.timerSeconds <= 0 || allNonAgentsDecided) {
      clearRoomTimers(room);
      startInspectionPhase(room);
    } else {
      emitRoomState(room);
    }
  }, 1000);
}

function startInspectionPhase(room) {
  clearRoomTimers(room);
  const agent = room.participants[room.roundIndex];
  const requesters = room.participants.filter(
    (p) => p.id !== agent.id && p.hasRequestedAccess
  );

  room.inspectionQueue = requesters.map((r) => r.id);
  room.inspectionIndex = 0;
  room.inspectionResults = [];
  room.agentSessionStats = { hits: 0, errors: 0 };

  if (room.inspectionQueue.length === 0) {
    room.phase = "inspection";
    room.agentActivity = "Nenhum participante solicitou acesso nesta rodada.";
    emitRoomState(room);
    room.timeoutId = setTimeout(() => {
      finishCurrentRound(room);
    }, 2500);
    return;
  }

  room.phase = "inspection";
  beginNextRequester(room);
}

function beginNextRequester(room) {
  clearRoomTimers(room);
  const agent = room.participants[room.roundIndex];
  const targetId = room.inspectionQueue[room.inspectionIndex];
  const target = room.participants.find((p) => p.id === targetId);

  if (!target) {
    advanceInspectionOrRound(room);
    return;
  }

  room.timerSeconds = 30;
  room.agentActivity = `Analisando ${target.name} (${room.inspectionIndex + 1}/${room.inspectionQueue.length}) — 30s.`;
  emitRoomState(room);

  // Se o Agente for uma IA, ela decide automaticamente após breve pausa
  if (agent.isAI) {
    room.timeoutId = setTimeout(() => {
      const granted = Math.random() < agent.aiProfile.grantChance;
      processAgentDecision(room, agent, target, granted, false);
    }, 1400);
  }

  room.intervalId = setInterval(() => {
    room.timerSeconds -= 1;
    if (room.timerSeconds <= 0) {
      clearRoomTimers(room);
      if (!agent.isAI) {
        // Tempo esgotado: decisão marcada como errada, solicitante recebe +1 ponto
        processAgentDecision(room, agent, target, false, true);
      }
    } else {
      emitRoomState(room);
    }
  }, 1000);
}

function processAgentDecision(room, agent, target, granted, timedOut) {
  clearRoomTimers(room);

  // Regra correta: IA deve ter acesso concedido (true); Humano deve ter acesso negado (false)
  const expectedGrant = target.isAI === true;
  const isCorrect = !timedOut && granted === expectedGrant;

  if (isCorrect) {
    room.agentSessionStats.hits += 1;
    if (!agent.isAI) {
      agent.points += 3;
    }
  } else {
    room.agentSessionStats.errors += 1;
  }

  // Solicitante recebe +1 ponto se receber acesso de outro jogador humano (inclusive se tempo do Agente expirou)
  if ((granted || timedOut) && !agent.isAI && !target.isAI) {
    target.points += 1;
  }

  const statusLabel = timedOut
    ? "TEMPO ESGOTADO (ERRO)"
    : granted
    ? "ACESSO CONCEDIDO"
    : "ACESSO NEGADO";

  room.inspectionResults.push({
    targetId: target.id,
    targetName: target.name,
    statusLabel,
    timedOut
  });

  room.agentActivity = `${agent.name} registrou ${statusLabel} para ${target.name}.`;
  emitRoomState(room);

  room.timeoutId = setTimeout(() => {
    advanceInspectionOrRound(room);
  }, 1300);
}

function advanceInspectionOrRound(room) {
  clearRoomTimers(room);
  room.inspectionIndex += 1;
  if (room.inspectionIndex < room.inspectionQueue.length) {
    beginNextRequester(room);
  } else {
    finishCurrentRound(room);
  }
}

function finishCurrentRound(room) {
  clearRoomTimers(room);
  const agent = room.participants[room.roundIndex];

  // Se o Agente atual for um jogador humano, exibe o Relatório da Central exclusivo
  if (agent && !agent.isAI) {
    agent.centralReport = {
      round: room.roundIndex + 1,
      hits: room.agentSessionStats.hits,
      errors: room.agentSessionStats.errors,
      pointsEarned: room.agentSessionStats.hits * 3
    };
    room.phase = "central_report";
    room.agentActivity = `Recebendo Relatório da Central após concluir sua inspeção.`;
    emitRoomState(room);
    return;
  }

  proceedAfterRound(room);
}

function proceedAfterRound(room) {
  clearRoomTimers(room);
  room.roundIndex += 1;

  if (room.roundIndex >= room.participants.length) {
    room.phase = "finished";
    room.agentActivity = "Operação encerrada.";
    const sorted = [...room.participants].sort((a, b) => b.points - a.points);
    room.finalResults = {
      winner: sorted[0] ? { name: sorted[0].name, role: sorted[0].role, points: sorted[0].points } : null,
      ranking: sorted.map((p, idx) => ({
        position: idx + 1,
        id: p.id,
        name: p.name,
        isAI: p.isAI,
        role: p.role,
        aiModel: p.aiProfile ? p.aiProfile.id : null,
        points: p.points
      }))
    };
    emitRoomState(room);
    return;
  }

  startRoutePhase(room);
}

io.on("connection", (socket) => {
  socket.on("create_room", ({ name }) => {
    const cleanName = (name || "").trim();
    if (!cleanName) return socket.emit("error_msg", "Informe seu codinome antes de criar a sala.");

    let code = generateCode();
    while (rooms.has(code)) code = generateCode();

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
      logs: [],
      intervalId: null,
      timeoutId: null
    };

    rooms.set(code, room);
    socket.data.roomCode = code;
    socket.data.playerId = playerId;
    socket.join(code);
    emitRoomState(room);
  });

  socket.on("join_room", ({ name, code }) => {
    const cleanName = (name || "").trim();
    const cleanCode = (code || "").trim().toUpperCase();
    if (!cleanName) return socket.emit("error_msg", "Informe seu codinome antes de entrar.");

    const room = rooms.get(cleanCode);
    if (!room) return socket.emit("error_msg", "Sala não encontrada.");
    if (room.phase !== "lobby") return socket.emit("error_msg", "A inspeção já começou nesta sala.");

    const playerId = "P_" + Math.random().toString(36).slice(2, 8);
    room.lobbyClients.push({ id: playerId, name: cleanName, socketId: socket.id });
    socket.data.roomCode = cleanCode;
    socket.data.playerId = playerId;
    socket.join(cleanCode);
    emitRoomState(room);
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

    const aiCount = humans.length;
    const shuffledAiNames = shuffle(AI_NAMES);
    const ais = [];

    for (let i = 0; i < aiCount; i++) {
      const profile = AI_PROFILES[Math.floor(Math.random() * AI_PROFILES.length)];
      const fixedRequestChance = Number((0.25 + Math.random() * 0.55).toFixed(2));
      ais.push({
        id: "AI_" + (i + 1) + "_" + Math.random().toString(36).slice(2, 5),
        socketId: null,
        name: shuffledAiNames[i] || `BOT-${i + 1}`,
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

    room.participants = shuffle([...humans, ...ais]);
    room.roundIndex = 0;
    startRoutePhase(room);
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
      const cleanQ = (question || "").trim();
      if (!cleanQ) return socket.emit("error_msg", "Escreva uma pergunta antes de enviar.");
      actor.hasActedInRoute = true;
      triggerGeneralQuestion(room, actor, cleanQ);
      return;
    }

    if (action === "suspect") {
      const target = room.participants.find((p) => p.id === targetId);
      if (!target) return;
      target.suspected = true;
      actor.hasActedInRoute = true;
      room.agentActivity = `Fase de rota em andamento (${actor.name} registrou uma ação).`;
      emitRoomState(room);
      return;
    }

    if (action === "consult") {
      if (actor.usedConsult) return socket.emit("error_msg", "Você já usou Consultar Central nesta partida.");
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
      emitRoomState(room);
      return;
    }

    if (action === "declare_human") {
      if (actor.usedDeclare) return socket.emit("error_msg", "Você já usou Declarar Humanidade nesta partida.");
      actor.usedDeclare = true;
      actor.declaredHuman = true;
      actor.hasActedInRoute = true;
      room.agentActivity = `Fase de rota em andamento (${actor.name} registrou uma ação).`;
      emitRoomState(room);
    }
  });

  socket.on("submit_question_answer", ({ answer }) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || room.phase !== "question") return;
    const actor = room.participants.find((p) => p.id === socket.data.playerId);
    if (!actor || actor.isAI) return;

    const already = room.questionAnswers.some((a) => a.participantId === actor.id);
    if (already) return;

    room.questionAnswers.push({
      participantId: actor.id,
      name: actor.name,
      answer: (answer || "").trim() || "(Resposta em branco)"
    });

    const allAnswered = room.participants.every((p) =>
      room.questionAnswers.some((a) => a.participantId === p.id)
    );

    if (allAnswered) {
      clearRoomTimers(room);
      room.phase = "answers_board";
      room.agentActivity = "Todas as respostas recebidas. Aguardando o Host avançar.";
    }

    emitRoomState(room);
  });

  socket.on("host_advance_from_route", () => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || socket.data.playerId !== room.hostId) return;
    if (room.phase === "route" || room.phase === "answers_board") {
      startAgentAnnouncement(room);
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
      clearRoomTimers(room);
      startInspectionPhase(room);
    } else {
      emitRoomState(room);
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

    processAgentDecision(room, agent, target, Boolean(grant), false);
  });

  socket.on("ack_central_report", () => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || room.phase !== "central_report") return;
    const agent = room.participants[room.roundIndex];
    if (!agent || agent.id !== socket.data.playerId) return;
    proceedAfterRound(room);
  });

  socket.on("disconnect", () => {
    const code = socket.data.roomCode;
    const playerId = socket.data.playerId;
    if (!code || !rooms.has(code)) return;

    const room = rooms.get(code);
    if (room.phase === "lobby") {
      room.lobbyClients = room.lobbyClients.filter((c) => c.id !== playerId);
      if (room.lobbyClients.length === 0) {
        clearRoomTimers(room);
        rooms.delete(code);
        return;
      }
      if (room.hostId === playerId) {
        room.hostId = room.lobbyClients[0].id;
      }
      emitRoomState(room);
    }
  });
});

server.listen(PORT, () => {
  console.log(`Digital Borders server running on port ${PORT}`);
});
