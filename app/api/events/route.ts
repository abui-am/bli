import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { NextResponse } from 'next/server';

export async function GET() {
  try {
    const root = process.cwd();
    const eventsPath = path.join(root, 'bali-2026-events.json');
    const eventsRaw = await readFile(eventsPath, 'utf8');
    const events = JSON.parse(eventsRaw);

    const today = new Date('2026-03-28'); // Using date from system prompt
    
    // Find the nearest upcoming event
    let nearestIndex = -1;
    let minDiff = Infinity;

    events.forEach((event: any, index: number) => {
      // Try to parse the date. Some are ranges like "March 16–17, 2026"
      // We need to ensure the year is included in the parsing
      let dateStr = event.date.split(/[–-]/)[0].trim();
      
      // If the split date doesn't contain the year (e.g., "April 15"), append the year from the original string
      const yearMatch = event.date.match(/\d{4}$/);
      if (yearMatch && !dateStr.includes(yearMatch[0])) {
        dateStr = `${dateStr}, ${yearMatch[0]}`;
      }
      
      const eventDate = new Date(dateStr);
      
      if (!isNaN(eventDate.getTime())) {
        const diff = eventDate.getTime() - today.getTime();
        if (diff >= 0 && diff < minDiff) {
          minDiff = diff;
          nearestIndex = index;
        }
      }
    });

    return NextResponse.json({
      events: events.map((e: any, i: number) => ({
        ...e,
        id: `event-${i}`,
        isNearest: i === nearestIndex
      }))
    });
  } catch (error) {
    console.error('Failed to load events:', error);
    return NextResponse.json({ error: 'Failed to load events' }, { status: 500 });
  }
}
