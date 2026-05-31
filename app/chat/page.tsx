'use client';

import { useChat } from '@ai-sdk/react';
import { TextStreamChatTransport } from 'ai';
import { ArrowUp, Bot, Calendar, ChevronDown, Info, Loader2, Sparkles, User, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { motion, AnimatePresence } from 'framer-motion';

function extractYouTubeVideoIds(text: string): string[] {
  const ids = new Set<string>();
  const patterns = [
    /youtube\.com\/watch\?v=([A-Za-z0-9_-]{11})/g,
    /youtu\.be\/([A-Za-z0-9_-]{11})/g,
    /youtube\.com\/shorts\/([A-Za-z0-9_-]{11})/g,
  ];

  for (const pattern of patterns) {
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(text)) !== null) {
      if (match[1]) ids.add(match[1]);
    }
  }

  return Array.from(ids).slice(0, 2);
}

type Event = {
  id: string;
  date: string;
  name: string;
  priority: 'high' | 'medium' | 'low';
  description?: string;
  detail?: string;
  isNearest: boolean;
  do: string[];
  dont: string[];
};

type ChatPart = { text?: string };
type ChatMessage = {
  id: string;
  role: string;
  parts?: ChatPart[];
  content?: unknown;
};

export default function ChatPage() {
  const [input, setInput] = useState('');
  const [prefix, setPrefix] = useState<'allowed' | 'what' | 'none'>('none');
  const [events, setEvents] = useState<Event[]>([]);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [viewingEvent, setViewingEvent] = useState<Event | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const eventsContainerRef = useRef<HTMLDivElement>(null);

  // Use refs to avoid stale closures in the transport
  const selectedEventIdRef = useRef<string | null>(null);
  const prefixRef = useRef<'allowed' | 'what' | 'none'>('none');

  useEffect(() => {
    selectedEventIdRef.current = selectedEventId;
  }, [selectedEventId]);

  useEffect(() => {
    prefixRef.current = prefix;
  }, [prefix]);

  const transport = useMemo(
    () =>
      new TextStreamChatTransport({
        api: '/api/chat',
        // Custom fetch to inject the latest state into the body
        fetch: (url, options) => {
          const body = JSON.parse(options?.body as string || '{}');
          return fetch(url, {
            ...options,
            body: JSON.stringify({
              ...body,
              selectedEventId: selectedEventIdRef.current,
              currentPrefix: prefixRef.current,
            }),
          });
        },
      }),
    []
  );

  const { messages, sendMessage, status } = useChat({
    transport,
  }) as {
    messages: ChatMessage[];
    sendMessage: (message: { text: string }) => Promise<void>;
    status: string;
  };
  const isLoading = status === 'streaming';
  const hasMessages = messages.length > 0;
  const recommendedVideoIds = useMemo(() => {
    const lastAssistant = [...messages].reverse().find((m) => m.role !== 'user');
    if (!lastAssistant) return [];

    const text = Array.isArray(lastAssistant.parts)
      ? lastAssistant.parts.map((p) => (typeof p?.text === 'string' ? p.text : '')).join('')
      : typeof lastAssistant.content === 'string'
        ? lastAssistant.content
        : '';

    return extractYouTubeVideoIds(text);
  }, [messages]);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const starterPrompts = [
    'drive a scooter without a license',
    'work on a tourist visa',
    'wear a bikini in public streets',
    'use a drone at temples',
  ];

  const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInput(e.target.value);
  };

  const sendCurrentInput = async () => {
    const userText = input.trim();
    if (!userText || isLoading) return;
    setInput('');
    
    const selectedEvent = events.find(e => e.id === selectedEventId);
    
    let fullMessage = '';
    
    if (prefix === 'none') {
      fullMessage = userText;
    } else {
      const currentPrefixText = prefix === 'allowed' ? 'Am I allowed to' : 'What is';
      if (userText.toLowerCase().startsWith(currentPrefixText.toLowerCase())) {
        fullMessage = userText;
      } else {
        fullMessage = `${currentPrefixText} ${userText}`;
      }
    }
      
    if (selectedEvent) {
      fullMessage = `${fullMessage} |context:${selectedEvent.name}|`;
    }
    
    await sendMessage({ text: fullMessage });
  };

  const onFormSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    await sendCurrentInput();
  };

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  const resizeComposer = () => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = '0px';
    textarea.style.height = `${Math.min(textarea.scrollHeight, 220)}px`;
  };

  const submitPrompt = async (text: string) => {
    if (!text.trim() || isLoading) return;
    setInput('');
    
    const selectedEvent = events.find(e => e.id === selectedEventId);
    let fullMessage = '';
    
    if (prefix === 'none') {
      fullMessage = text;
    } else {
      const currentPrefixText = prefix === 'allowed' ? 'Am I allowed to' : 'What is';
      fullMessage = `${currentPrefixText} ${text}`;
    }
      
    await sendMessage({ text: fullMessage });
  };

  useEffect(() => {
    async function fetchEvents() {
      try {
        const response = await fetch('/api/events');
        const data = await response.json();
        if (data.events) {
          setEvents(data.events);
          const nearest = data.events.find((e: Event) => e.isNearest);
          if (nearest) {
            setSelectedEventId(nearest.id);
          }
        }
      } catch (error) {
        console.error('Failed to fetch events:', error);
      }
    }
    fetchEvents();
  }, []);

  useEffect(() => {
    if (selectedEventId && events.length > 0 && eventsContainerRef.current) {
      // Use requestAnimationFrame to ensure the DOM has updated
      requestAnimationFrame(() => {
        const selectedEl = document.getElementById(`event-btn-${selectedEventId}`);
        if (selectedEl) {
          selectedEl.scrollIntoView({
            behavior: 'smooth',
            block: 'nearest',
            inline: 'center',
          });
        }
      });
    }
  }, [selectedEventId, events.length]);

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  useEffect(() => {
    resizeComposer();
  }, [input]);

  const selectedEvent = events.find((e) => e.id === selectedEventId);

  return (
    <div className="flex h-screen bg-zinc-50 dark:bg-zinc-950">
      <section className="mx-auto flex w-full max-w-4xl flex-col">
        <header className="sticky top-0 z-10 border-b border-zinc-200/70 bg-zinc-50/90 px-4 py-4 backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/90 sm:px-6">
          <div className="flex items-center justify-between">
            <h1 className="flex items-center gap-2 text-lg font-semibold text-zinc-900 dark:text-zinc-100">
              <Bot className="h-5 w-5 text-emerald-500" />
              Bli, Your bali locals friend
            </h1>
            <div className="flex items-center gap-2 text-sm text-zinc-500 dark:text-zinc-400">
              <span
                className={cn(
                  'h-2 w-2 rounded-full',
                  isLoading ? 'animate-pulse bg-emerald-500' : 'bg-zinc-400 dark:bg-zinc-500'
                )}
              />
              {isLoading ? 'Thinking…' : 'Ready'}
            </div>
          </div>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            Ask Bali law, customs, and practical trip questions with natural chat flow.
          </p>
        </header>

        <div className="flex-1 overflow-y-auto px-4 pb-5 pt-6 custom-scrollbar sm:px-6">
          {!hasMessages && (
            <div className="mx-auto flex h-full w-full max-w-2xl flex-col items-center justify-center">
              <div className="rounded-2xl border border-zinc-200 bg-white px-5 py-4 text-center shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
                <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-emerald-500/10">
                  <Sparkles className="h-5 w-5 text-emerald-500" />
                </div>
                <h2 className="mt-3 text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                  What can I help with?
                </h2>
                <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
                  Try one of these prompts to get started.
                </p>
              </div>
              <div className="mt-6 grid w-full gap-3 sm:grid-cols-2">
                {starterPrompts.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => submitPrompt(prompt)}
                    disabled={isLoading}
                    className="rounded-xl border border-zinc-200 bg-white px-4 py-3 text-left text-sm text-zinc-700 transition hover:border-zinc-300 hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-60 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-zinc-700 dark:hover:bg-zinc-800"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          )}

          {hasMessages && (
            <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
              {messages.map((m) => (
                <div
                  key={m.id}
                  className={cn('flex w-full gap-3', m.role === 'user' ? 'justify-end' : 'justify-start')}
                >
                  {m.role !== 'user' && (
                    <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-500/10">
                      <Bot className="h-4 w-4 text-emerald-600" />
                    </div>
                  )}
                  <div
                    className={cn(
                      'max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed shadow-sm',
                      m.role === 'user'
                        ? 'rounded-br-md bg-zinc-900 text-zinc-50 dark:bg-zinc-100 dark:text-zinc-900'
                        : 'rounded-bl-md border border-zinc-200 bg-white text-zinc-800 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200'
                    )}
                  >
                    {m.role === 'user' ? (
                      <div className="flex flex-col gap-2">
                        <div className="whitespace-pre-wrap">
                          {Array.isArray(m.parts)
                            ? m.parts.map((part, i: number) => {
                                const text = typeof part?.text === 'string' ? part.text : '';
                                if (text.includes('|context:')) {
                                  return (
                                    <span key={i}>
                                      {text.split('|context:')[0].trim()}
                                    </span>
                                  );
                                }
                                return <span key={i}>{text}</span>;
                              })
                            : typeof m.content === 'string'
                              ? m.content.includes('|context:')
                                ? m.content.split('|context:')[0].trim()
                                : m.content
                              : String(m.content ?? '')}
                        </div>
                        {((typeof m.content === 'string' && m.content.includes('|context:')) ||
                          (Array.isArray(m.parts) &&
                            m.parts.some(
                              (p) => typeof p.text === 'string' && p.text.includes('|context:')
                            ))) && (
                          <div className="flex items-center gap-1.5 self-end rounded-lg bg-zinc-800/40 px-2 py-1 text-[10px] font-bold text-zinc-300 backdrop-blur-sm dark:bg-zinc-200/40 dark:text-zinc-700">
                            <Calendar className="h-2.5 w-2.5" />
                            <span>
                              {(() => {
                                const content =
                                  typeof m.content === 'string'
                                    ? m.content
                                    : Array.isArray(m.parts)
                                      ? m.parts.map((p) => p.text).join('')
                                      : '';
                                return (
                                  content.split('|context:')[1]?.split('|')[0] || 'Unknown Context'
                                );
                              })()}
                            </span>
                          </div>
                        )}
                      </div>
                    ) : (
                      <ReactMarkdown
                        remarkPlugins={[remarkGfm]}
                        components={{
                          a: ({ href, children }) => (
                            <a
                              href={href}
                              target="_blank"
                              rel="noreferrer"
                              className="font-semibold text-emerald-600 hover:text-emerald-700 dark:text-emerald-400 dark:hover:text-emerald-300"
                            >
                              {children}
                            </a>
                          ),
                          p: ({ children }) => {
                            const text = String(children).trim();
                            const isHeader = ['answer', 'risk level', 'quick tips', 'sources'].includes(
                              text.toLowerCase()
                            );

                            if (isHeader) {
                              const isAnswer = text.toLowerCase().includes('answer');
                              const isRisk = text.toLowerCase().includes('risk');
                              const isTips = text.toLowerCase().includes('tips');

                              return (
                                <h3
                                  className={cn(
                                    'mb-2 flex items-center gap-2 text-base font-bold',
                                    isAnswer && 'text-emerald-600 dark:text-emerald-400',
                                    isRisk && 'text-amber-600 dark:text-amber-400',
                                    isTips && 'text-blue-600 dark:text-blue-400',
                                    !isAnswer && !isRisk && !isTips && 'text-zinc-900 dark:text-zinc-100'
                                  )}
                                >
                                  {isAnswer && <Sparkles className="h-4 w-4" />}
                                  {isRisk && <Loader2 className="h-4 w-4" />}
                                  {children}
                                </h3>
                              );
                            }

                            return <p className="mb-2 last:mb-0">{children}</p>;
                          },
                          ul: ({ children }) => <ul className="mb-2 list-disc pl-4 last:mb-0">{children}</ul>,
                          ol: ({ children }) => <ol className="mb-2 list-decimal pl-4 last:mb-0">{children}</ol>,
                          li: ({ children }) => <li className="mb-1">{children}</li>,
                          h1: ({ children }) => <h1 className="mb-2 text-xl font-bold text-zinc-900 dark:text-zinc-100">{children}</h1>,
                          h2: ({ children }) => <h2 className="mb-2 text-lg font-bold text-zinc-900 dark:text-zinc-100">{children}</h2>,
                          h3: ({ children }) => {
                            const text = String(children);
                            const isAnswer = text.toLowerCase().includes('answer');
                            const isRisk = text.toLowerCase().includes('risk');
                            const isTips = text.toLowerCase().includes('tips');

                            return (
                              <h3
                                className={cn(
                                  'mb-2 flex items-center gap-2 text-base font-bold',
                                  isAnswer && 'text-emerald-600 dark:text-emerald-400',
                                  isRisk && 'text-amber-600 dark:text-amber-400',
                                  isTips && 'text-blue-600 dark:text-blue-400',
                                  !isAnswer && !isRisk && !isTips && 'text-zinc-900 dark:text-zinc-100'
                                )}
                              >
                                {isAnswer && <Sparkles className="h-4 w-4" />}
                                {isRisk && <Loader2 className="h-4 w-4" />}
                                {children}
                              </h3>
                            );
                          },
                          blockquote: ({ children }) => (
                            <blockquote className="mb-2 border-l-2 border-zinc-300 pl-4 italic dark:border-zinc-700">
                              {children}
                            </blockquote>
                          ),
                          code: ({
                            inline,
                            className,
                            children,
                            ...props
                          }: React.ComponentPropsWithoutRef<'code'> & { inline?: boolean }) => {
                            return !inline ? (
                              <pre className="mb-2 overflow-x-auto rounded bg-zinc-100 p-2 text-xs dark:bg-zinc-800">
                                <code className={className} {...props}>
                                  {children}
                                </code>
                              </pre>
                            ) : (
                              <code
                                className="rounded bg-zinc-100 px-1 py-0.5 font-mono text-xs dark:bg-zinc-800"
                                {...props}
                              >
                                {children}
                              </code>
                            );
                          },
                        }}
                      >
                        {Array.isArray(m.parts)
                          ? m.parts.map((part) => (typeof part?.text === 'string' ? part.text : '')).join('')
                          : typeof m.content === 'string'
                            ? m.content
                            : String(m.content ?? '')}
                      </ReactMarkdown>
                    )}
                  </div>
                  {m.role === 'user' && (
                    <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-zinc-200 dark:bg-zinc-800">
                      <User className="h-4 w-4 text-zinc-600 dark:text-zinc-300" />
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
          {isLoading && (
            <div className="mx-auto mt-4 flex w-full max-w-3xl items-center gap-2 px-1 text-sm text-zinc-500 dark:text-zinc-400">
              <Loader2 className="h-4 w-4 animate-spin" />
              Assistant is generating a response…
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        <div className="border-t border-zinc-200/80 bg-zinc-50/95 px-4 py-4 backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/95 sm:px-6">
          {recommendedVideoIds.length > 0 && (
            <div className="mx-auto mb-3 w-full max-w-3xl">
              <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Watch This
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {recommendedVideoIds.map((id) => (
                  <div
                    key={id}
                    className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm dark:border-zinc-800 dark:bg-zinc-900"
                  >
                    <div className="aspect-video">
                      <iframe
                        src={`https://www.youtube-nocookie.com/embed/${id}`}
                        title="YouTube video"
                        className="h-full w-full"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                        referrerPolicy="strict-origin-when-cross-origin"
                        allowFullScreen
                      />
                    </div>
                    <div className="flex items-center justify-between px-3 py-2">
                      <a
                        href={`https://www.youtube.com/watch?v=${id}`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs font-semibold text-emerald-600 hover:text-emerald-700 dark:text-emerald-400 dark:hover:text-emerald-300"
                      >
                        Open on YouTube
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
          {events.length > 0 && (
            <div className="mx-auto mb-3 flex w-full max-w-3xl flex-col gap-2">
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  <Calendar className="h-3.5 w-3.5" />
                  Context: Bali Festivals
                </label>
                {selectedEventId && (
                  <button
                    onClick={() => setSelectedEventId(null)}
                    className="flex items-center gap-1 text-xs text-zinc-400 transition hover:text-zinc-600 dark:hover:text-zinc-200"
                  >
                    <X className="h-3 w-3" />
                    Clear context
                  </button>
                )}
              </div>
              <div
                ref={eventsContainerRef}
                className="flex gap-2 overflow-x-auto pb-1 custom-scrollbar no-scrollbar scroll-smooth"
              >
                {events.map((event) => (
                  <div
                    key={event.id}
                    className={cn(
                      'relative flex shrink-0 flex-col items-start rounded-xl border px-3 py-2 text-left transition-all',
                      selectedEventId === event.id
                        ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/30'
                        : 'border-zinc-200 bg-white hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-zinc-700'
                    )}
                  >
                    <button
                      id={`event-btn-${event.id}`}
                      onClick={() => setSelectedEventId(event.id)}
                      className="absolute inset-0 z-0"
                    />
                    <div className="relative z-10 flex items-center gap-1.5 pointer-events-none">
                      <span className="text-[10px] font-bold uppercase text-zinc-400 dark:text-zinc-500">
                        {event.date}
                      </span>
                      {event.priority === 'high' && (
                        <span className="rounded-full bg-amber-500/10 px-1.5 py-0.5 text-[9px] font-bold text-amber-600 dark:text-amber-400">
                          Important
                        </span>
                      )}
                      {event.isNearest && (
                        <span className="rounded-full bg-emerald-500/10 px-1.5 py-0.5 text-[9px] font-bold text-emerald-600 dark:text-emerald-400">
                          Nearest
                        </span>
                      )}
                    </div>
                    <div className="relative z-10 flex w-full items-center justify-between gap-2">
                      <span
                        className={cn(
                          'truncate text-xs font-medium pointer-events-none',
                          selectedEventId === event.id
                            ? 'text-emerald-700 dark:text-emerald-300'
                            : 'text-zinc-700 dark:text-zinc-300'
                        )}
                      >
                        {event.name}
                      </span>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setViewingEvent(event);
                        }}
                        className="relative z-20 rounded-full p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                      >
                        <Info className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
          <form
            onSubmit={onFormSubmit}
            className="mx-auto flex w-full max-w-3xl flex-col rounded-2xl border border-zinc-200 bg-white p-1 shadow-sm transition focus-within:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-900 dark:focus-within:border-zinc-700"
          >
            <div className="flex flex-wrap items-center gap-x-1.5 px-3 pt-2 text-sm font-medium text-zinc-500 dark:text-zinc-400">
              <div className="relative inline-block">
                <select
                  value={prefix}
                  onChange={(e) => setPrefix(e.target.value as 'allowed' | 'what' | 'none')}
                  className="appearance-none bg-transparent pr-5 font-bold text-zinc-900 outline-none transition-colors hover:text-emerald-600 dark:text-zinc-100 dark:hover:text-emerald-400"
                >
                  <option value="none">Ask anything</option>
                  <option value="allowed">Am I allowed to</option>
                  <option value="what">What is</option>
                </select>
                <ChevronDown className="pointer-events-none absolute right-0 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
              </div>
              {selectedEvent && (
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex shrink-0 items-center gap-1.5 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                    <Calendar className="h-3 w-3" />
                    <span>during {selectedEvent.name}</span>
                  </div>
                  {selectedEvent.priority === 'high' && (
                    <span className="text-[10px] font-medium text-amber-600 animate-pulse dark:text-amber-400">
                      This is a very important event. Ask Bli a lot about the rules!
                    </span>
                  )}
                </div>
              )}
            </div>
            <div className="flex items-end gap-3 p-1">
              <textarea
                ref={textareaRef}
                value={input}
                placeholder={
                  selectedEvent
                    ? `during ${selectedEvent.name}…`
                    : prefix === 'allowed'
                      ? 'drive a scooter / visit a temple…'
                      : prefix === 'what'
                        ? 'the Melasti festival / Nyepi rules…'
                        : 'Ask Bli anything about Bali…'
                }
                onChange={handleInputChange}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void sendCurrentInput();
                  }
                }}
                rows={1}
                className="max-h-[220px] min-h-[44px] w-full resize-none bg-transparent px-2 py-2 text-sm text-zinc-900 outline-none placeholder:text-zinc-400 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                disabled={isLoading}
              />
              <button
                type="submit"
                disabled={!input.trim() || isLoading}
                className="mb-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-zinc-50 transition hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
              >
                <ArrowUp className="h-4 w-4" />
              </button>
            </div>
          </form>
          <p className="mx-auto mt-2 max-w-3xl px-1 text-xs text-zinc-500 dark:text-zinc-400">
            Press Enter to send, Shift + Enter for new line.
          </p>
        </div>
      </section>
      
      <AnimatePresence>
        {viewingEvent && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setViewingEvent(null)}
              className="absolute inset-0 bg-zinc-950/60 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="relative w-full max-w-md overflow-hidden rounded-3xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-900"
            >
              <div className="flex items-center justify-between border-b border-zinc-100 p-6 dark:border-zinc-800">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                    <Calendar className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-lg font-bold text-zinc-900 dark:text-zinc-100">
                        {viewingEvent.name}
                      </h3>
                      {viewingEvent.priority === 'high' && (
                        <span className="rounded-full bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold text-amber-600 dark:text-amber-400">
                          Important
                        </span>
                      )}
                    </div>
                    <p className="text-sm font-medium text-zinc-500">{viewingEvent.date}</p>
                  </div>
                </div>
                <button
                  onClick={() => setViewingEvent(null)}
                  className="rounded-full p-2 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-600 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              
              <div className="max-h-[60vh] overflow-y-auto p-6 custom-scrollbar">
                <div className="space-y-6">
                  {viewingEvent.description && (
                    <div>
                      <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                        Overview
                      </h4>
                      <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                        {viewingEvent.description}
                      </p>
                    </div>
                  )}

                  {viewingEvent.detail && (
                    <div>
                      <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                        Key Details
                      </h4>
                      <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                        {viewingEvent.detail}
                      </p>
                    </div>
                  )}

                  {viewingEvent.do && viewingEvent.do.length > 0 && (
                    <div>
                      <h4 className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                        <Sparkles className="h-4 w-4" />
                        Recommended (Do)
                      </h4>
                      <ul className="space-y-2">
                        {viewingEvent.do.map((item, i) => (
                          <li key={i} className="flex gap-2 text-sm text-zinc-600 dark:text-zinc-400">
                            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
                            {item}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  
                  {viewingEvent.dont && viewingEvent.dont.length > 0 && (
                    <div>
                      <h4 className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                        <X className="h-4 w-4" />
                        Avoid (Don't)
                      </h4>
                      <ul className="space-y-2">
                        {viewingEvent.dont.map((item, i) => (
                          <li key={i} className="flex gap-2 text-sm text-zinc-600 dark:text-zinc-400">
                            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
                            {item}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  
                  {(!viewingEvent.do || viewingEvent.do.length === 0) && (!viewingEvent.dont || viewingEvent.dont.length === 0) && (
                    <p className="text-center text-sm italic text-zinc-500">
                      No specific behavioral guidelines listed for this event.
                    </p>
                  )}
                </div>
              </div>
              
              <div className="bg-zinc-50 p-6 dark:bg-zinc-800/50">
                <button
                  onClick={() => {
                    setSelectedEventId(viewingEvent.id);
                    setViewingEvent(null);
                  }}
                  className="w-full rounded-2xl bg-zinc-900 py-3 text-sm font-bold text-white transition hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
                >
                  Use as Chat Context
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
