import { openai } from '@ai-sdk/openai';
import { convertToModelMessages, streamText } from 'ai';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

export const maxDuration = 30;

type RagDoc = {
  source: string;
  text: string;
};

type EventEntry = {
  date: string;
  name: string;
  description?: string;
  detail?: string;
  do: string[];
  dont: string[];
};

let ragDocsPromise: Promise<RagDoc[]> | null = null;

async function loadRagDocs() {
  if (ragDocsPromise) {
    return ragDocsPromise;
  }

  ragDocsPromise = (async () => {
    const root = process.cwd();
    const eventsPath = path.join(root, 'bali-2026-events.json');
    const lawPath = path.join(root, 'bali-law-guide.md');
    const [eventsRaw, lawRaw] = await Promise.all([
      readFile(eventsPath, 'utf8'),
      readFile(lawPath, 'utf8'),
    ]);

    const events = JSON.parse(eventsRaw) as EventEntry[];
    const eventDocs: RagDoc[] = events.map((event) => ({
      source: `bali-2026-events.json | ${event.date} | ${event.name}`,
      text: [
        `Date: ${event.date}`,
        `Event: ${event.name}`,
        event.description ? `Overview: ${event.description}` : '',
        event.detail ? `Key Details: ${event.detail}` : '',
        `Do: ${event.do.join('; ') || 'None'}`,
        `Dont: ${event.dont.join('; ') || 'None'}`,
      ].filter(Boolean).join('\n'),
    }));

    const sections = lawRaw
      .split(/\n(?=##\s)/g)
      .map((section) => section.trim())
      .filter(Boolean);

    const lawDocs: RagDoc[] = sections.map((section) => {
      const firstLine = section.split('\n')[0]?.replace(/^##\s*/, '').trim() || 'General';
      return {
        source: `bali-law-guide.md | ${firstLine}`,
        text: section,
      };
    });

    return [...eventDocs, ...lawDocs];
  })();

  return ragDocsPromise;
}

function tokenize(text: string) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length > 2);
}

function extractLatestUserText(uiMessages: unknown[]) {
  for (let i = uiMessages.length - 1; i >= 0; i -= 1) {
    const msg = uiMessages[i] as { role?: string; parts?: unknown[]; content?: unknown };
    if (msg?.role !== 'user') {
      continue;
    }
    if (Array.isArray(msg.parts)) {
      const text = msg.parts
        .map((part) => {
          if (typeof part === 'string') {
            return part;
          }
          if (part && typeof part === 'object' && 'text' in part) {
            const textPart = (part as { text?: unknown }).text;
            return typeof textPart === 'string' ? textPart : '';
          }
          return '';
        })
        .join(' ')
        .trim();
      if (text) {
        return text;
      }
    }
    if (typeof msg.content === 'string' && msg.content.trim()) {
      return msg.content.trim();
    }
  }
  return '';
}

function retrieveContext(docs: RagDoc[], query: string, limit = 6) {
  if (!Array.isArray(docs)) {
    console.error('retrieveContext: docs is not an array', docs);
    return [];
  }
  const queryTokens = new Set(tokenize(query));
  if (queryTokens.size === 0) {
    return docs.slice(0, Math.min(limit, 3));
  }

  const scored = docs
    .map((doc) => {
      const docTokens = tokenize(`${doc.source}\n${doc.text}`);
      let overlap = 0;
      for (const token of docTokens) {
        if (queryTokens.has(token)) {
          overlap += 1;
        }
      }
      return { doc, score: overlap };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((item) => item.doc);

  return scored.length > 0 ? scored : docs.slice(0, Math.min(limit, 3));
}

export async function POST(req: Request) {
  if (!process.env.OPENAI_API_KEY) {
    return Response.json(
      { error: 'Missing OPENAI_API_KEY environment variable' },
      { status: 500 }
    );
  }

  const body = await req.json().catch(() => null);
  const uiMessages = Array.isArray(body?.messages) ? body.messages : null;
  const selectedEventId = body?.selectedEventId;
  const currentPrefix = body?.currentPrefix;

  console.log('Bli Chat API Request Received:', {
    selectedEventId,
    currentPrefix,
    messageCount: uiMessages?.length
  });

  if (!uiMessages) {
    return Response.json({ error: 'Invalid messages payload' }, { status: 400 });
  }

  try {
    const docs = await loadRagDocs();
    const rawQuery = extractLatestUserText(uiMessages);
    
    // Find the selected event if any
    let selectedEventContext = '';
    let augmentedQuery = rawQuery;
    let selectedEventName = '';

    if (selectedEventId && Array.isArray(docs)) {
      const eventIndex = parseInt(selectedEventId.replace('event-', ''), 10);
      if (!isNaN(eventIndex) && docs[eventIndex]) {
        const doc = docs[eventIndex];
        selectedEventName = doc.source.split('|').pop()?.trim() || '';
        selectedEventContext = `\n\n--- CRITICAL CONTEXT: SELECTED EVENT ---\nSource: ${doc.source}\nContent: ${doc.text}\n------------------------------\n`;
        
        // Augment the query with the event name for better RAG retrieval
        if (selectedEventName && !rawQuery.toLowerCase().includes(selectedEventName.toLowerCase())) {
          augmentedQuery = `${rawQuery} during ${selectedEventName}`;
        }
        console.log(`Using selected event context: ${selectedEventName}`);
      } else {
        console.warn(`Selected event ID ${selectedEventId} not found in docs at index ${eventIndex}`);
      }
    }

    const hits = retrieveContext(docs || [], augmentedQuery);
    
    let retrievedContext = '';
    if (hits && Array.isArray(hits)) {
      retrievedContext = hits.map((hit, i) => {
        if (!hit) return '';
        return `[${i + 1}] ${hit.source || 'Unknown'}\n${hit.text || ''}`;
      }).join('\n\n');
    }

    const finalContext = selectedEventContext + retrievedContext;
    const selectedEvent = selectedEventId && Array.isArray(docs) 
      ? docs[parseInt(selectedEventId.replace('event-', ''), 10)] 
      : null;
    
    const isAllowedQuestion = currentPrefix === 'allowed';
    
    // Augment the last user message to ensure the model knows the context
    const modelMessages = await convertToModelMessages(uiMessages);
    if (selectedEventId && Array.isArray(docs) && modelMessages.length > 0) {
      const eventIndex = parseInt(selectedEventId.replace('event-', ''), 10);
      if (!isNaN(eventIndex) && docs[eventIndex]) {
        const doc = docs[eventIndex];
        const eventName = doc.source.split('|').pop()?.trim() || '';
        const lastMessage = modelMessages[modelMessages.length - 1];
        
        if (lastMessage.role === 'user') {
          // Clean up the context tag from the message for the model
          if (typeof lastMessage.content === 'string') {
            lastMessage.content = lastMessage.content.split('|context:')[0].trim();
          } else if (Array.isArray(lastMessage.content)) {
            const textPart = lastMessage.content.find(part => part.type === 'text') as { type: 'text', text: string } | undefined;
            if (textPart) {
              textPart.text = textPart.text.split('|context:')[0].trim();
            }
          }
          
          // Re-append it clearly for the model
          const contextSuffix = ` (Context: during ${eventName})`;
          if (typeof lastMessage.content === 'string') {
            lastMessage.content = `${lastMessage.content}${contextSuffix}`;
          } else if (Array.isArray(lastMessage.content)) {
            const textPart = lastMessage.content.find(part => part.type === 'text') as { type: 'text', text: string } | undefined;
            if (textPart) {
              textPart.text = `${textPart.text}${contextSuffix}`;
            }
          }
        }
      }
    }
    
    console.log(`Bli Chat Request - Prefix: ${currentPrefix}, Event: ${selectedEventId}, Augmented: ${!!selectedEventName}`);
    
    const model = openai('gpt-4o-mini') as unknown as Parameters<typeof streamText>[0]['model'];
    const result = await streamText({
      model,
      system: `You are "Bli", a friendly Bali local and expert assistant.
Your goal is to provide clear, concise, and helpful advice about Bali laws, customs, and travel rules as if you are a local friend.

${selectedEventName ? `CRITICAL CONTEXT: The user has selected the "${selectedEventName}" festival. 
You MUST provide your answer specifically for this event context. 
If the user asks "test" or "what is this", describe the "${selectedEventName}" festival and any relevant rules.
DO NOT provide a general answer if an event is selected.` : ''}

CRITICAL: You MUST use the following Markdown headers for your response structure. Do not skip them.

### Answer
[Provide a clear direct answer to the user's question, using a friendly, local-friend tone. ${selectedEventName ? `Your answer MUST focus on the ${selectedEventName} context provided below.` : ''}]

${isAllowedQuestion ? `### Risk Level
[Choose one: Low / Medium / High / Critical] - [Brief explanation of why based on the laws and festival rules]
` : ''}
### Quick Tips
- [Tip 1]
- [Tip 2]
- [Tip 3]

### Sources
- [List the specific sources used, e.g., "${selectedEventName || 'Bali Law Guide'}"]

Use the retrieved context below to inform your answer. If context is insufficient, state what's missing and suggest official sources.

Retrieved context:
${finalContext}`,
      messages: modelMessages,
    });

    return result.toTextStreamResponse();
  } catch (error) {
    console.error('Chat API Error:', error);
    return Response.json(
      { error: 'Failed to process chat request', details: error instanceof Error ? error.message : String(error) },
      { status: 500 }
    );
  }
}
