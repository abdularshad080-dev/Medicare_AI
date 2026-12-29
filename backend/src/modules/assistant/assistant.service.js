import { prisma } from '../../lib/prisma.js';
import { httpError } from '../../lib/httpError.js';
import { addDaysToDateKey, formatLocalTime, getLocalParts, utcBoundsForLocalDay } from '../../lib/time.js';
import { computeAdherence } from '../../lib/adherence.js';
import { answerCareQuestion } from '../../providers/ai.provider.js';
import { generateDosesForPatient } from '../../jobs/doseGenerator.js';

// Read-only context retrieval from MySQL ("RAG for structured care records").
async function buildPatientContext(patientId) {
  const patient = await prisma.patient.findUnique({
    where: { id: patientId },
    select: {
      fullName: true,
      timezone: true,
      bloodGroup: true,
      allergies: { select: { substance: true, reaction: true } },
      conditions: { where: { resolvedOn: null }, select: { name: true } },
      clinicalNotes: {
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: { body: true, createdAt: true, author: { select: { fullName: true } } },
      },
      medications: {
        where: { status: 'ACTIVE' },
        orderBy: { name: 'asc' },
        include: {
          schedules: {
            where: { replacedAt: null },
            include: { times: { orderBy: { localTime: 'asc' } } },
          },
        },
      },
    },
  });
  if (!patient) throw httpError(404, 'Patient not found');

  const now = new Date();
  await generateDosesForPatient(patientId, { daysAhead: 1, now });
  const todayKey = getLocalParts(now, patient.timezone).dateKey;
  const { start: todayStart, end: todayEnd } = utcBoundsForLocalDay(todayKey, patient.timezone);
  const weekStart = utcBoundsForLocalDay(addDaysToDateKey(todayKey, -6), patient.timezone).start;

  const [todayDoses, weekDoses] = await Promise.all([
    prisma.scheduledDose.findMany({
      where: { patientId, scheduledAt: { gte: todayStart, lt: todayEnd }, status: { not: 'CANCELLED' } },
      orderBy: { scheduledAt: 'asc' },
    }),
    prisma.scheduledDose.findMany({
      where: { patientId, scheduledAt: { gte: weekStart, lte: now }, status: { not: 'CANCELLED' } },
    }),
  ]);

  return {
    patientName: patient.fullName,
    context: {
      todayDate: todayKey,
      timezone: patient.timezone,
      bloodGroup: patient.bloodGroup,
      allergies: patient.allergies,
      conditions: patient.conditions,
      medications: patient.medications.map((m) => ({
        name: m.name,
        strength: m.strength,
        form: m.form,
        instructions: m.instructions,
        times: m.schedules[0]?.times.map((t) => t.localTime) ?? [],
      })),
      todayDoses: todayDoses.map((d) => ({
        localTime: formatLocalTime(d.scheduledAt, patient.timezone),
        medicationName: d.medicationName,
        strength: d.strength,
        doseAmount: d.doseAmount,
        status: d.status,
      })),
      adherence7d: computeAdherence(weekDoses, now),
      clinicalNotes: patient.clinicalNotes.map((n) => ({
        author: n.author.fullName,
        body: n.body,
        date: n.createdAt.toISOString().slice(0, 10),
      })),
    },
  };
}

export function listConversations(userId, patientId) {
  return prisma.conversation.findMany({
    where: { userId, patientId },
    orderBy: { createdAt: 'desc' },
    take: 30,
    include: {
      messages: { orderBy: { createdAt: 'desc' }, take: 1 },
    },
  });
}

async function requireConversationOwner(userId, conversationId) {
  const conv = await prisma.conversation.findUnique({
    where: { id: conversationId },
    include: { messages: { orderBy: { createdAt: 'asc' } } },
  });
  if (!conv || conv.userId !== userId) throw httpError(404, 'Conversation not found');

  const member = await prisma.careMember.findFirst({
    where: { userId, patientId: conv.patientId, revokedAt: null },
    include: { permissions: true },
  });
  if (!member) throw httpError(404, 'Conversation not found');
  if (!member.permissions.some((p) => p.permission === 'USE_AI')) {
    throw httpError(403, 'You do not have permission to use the assistant for this patient');
  }
  return conv;
}

export async function getConversation(userId, conversationId) {
  return requireConversationOwner(userId, conversationId);
}

export async function deleteConversation(userId, conversationId) {
  await requireConversationOwner(userId, conversationId);
  await prisma.conversation.delete({ where: { id: conversationId } });
}

export async function askQuestion(userId, patientId, { question, conversationId }) {
  let conv = null;
  if (conversationId) {
    conv = await requireConversationOwner(userId, conversationId);
    if (conv.patientId !== patientId) throw httpError(404, 'Conversation not found');
  }

  const { patientName, context } = await buildPatientContext(patientId);
  const answer = await answerCareQuestion({
    question,
    context,
    patientName,
    history: conv?.messages ?? [],
  });

  const saved = await prisma.$transaction(async (tx) => {
    const activeConv = conv ?? await tx.conversation.create({
      data: { userId, patientId, title: question.slice(0, 60) },
    });
    const userMsg = await tx.message.create({
      data: { conversationId: activeConv.id, role: 'USER', content: question },
    });
    const assistantMsg = await tx.message.create({
      data: { conversationId: activeConv.id, role: 'ASSISTANT', content: answer.reply },
    });
    return { conversationId: activeConv.id, userMsg, assistantMsg };
  });

  return {
    conversationId: saved.conversationId,
    message: saved.assistantMsg,
    userMessage: saved.userMsg,
    refused: answer.refused,
    refusalCategory: answer.refusalCategory ?? null,
    sources: answer.sources,
    modelName: answer.modelName,
  };
}
