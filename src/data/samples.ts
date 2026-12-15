export interface SampleChapter {
  id: string;
  title: string;
  titleHi: string;
  level: string;
  text: string;
}

export const SAMPLE_CHAPTERS: SampleChapter[] = [
  {
    id: 'thirsty-crow',
    title: 'The Thirsty Crow',
    titleHi: 'प्यासा कौआ (कहानी)',
    level: 'कक्षा 4 · नैतिक कहानी',
    text: `Once upon a time, a thirsty crow flew over a village in search of water.
He saw a pot under a big tree in a quiet garden.
The crow sat on the pot and looked inside.
There was very little water at the bottom of the pot.
His beak could not reach the water.
Suddenly, the clever bird saw some small pebbles near the tree.
He picked up the pebbles one by one and dropped them into the pot.
Slowly, the water level rose to the top.
The happy crow drank the fresh water and flew away.`,
  },
  {
    id: 'light-shadows',
    title: 'Light and Shadows',
    titleHi: 'रोशनी और परछाई (विज्ञान)',
    level: 'कक्षा 6 · विज्ञान अध्याय',
    text: `The sun is the main natural source of light on Earth.
Sunlight travels in a straight line through the air.
We see different objects around us because light reflects from their surface.
Some objects like glass allow light to pass through them clearly.
Opaque objects like a stone or a wall block the path of light.
When an opaque object blocks light, it forms a dark shadow on the ground.
In the morning and evening, shadows are very long.
At noon, the sun is high in the sky and shadows become short.`,
  },
  {
    id: 'morning-school',
    title: 'A Morning at School',
    titleHi: 'स्कूल की एक सुबह',
    level: 'दैनिक अंग्रेज़ी अभ्यास',
    text: `I wake up early in the morning and wash my face.
I eat healthy food and pack my school bag carefully.
My friend and I walk together to school on a clean road.
Our teacher smiles and says good morning to every student in the classroom.
We open our English book and read the new chapter loudly.
Good habits and hard work always bring success in life.`,
  },
];

/**
 * Generates a crisp offline textbook page PNG on an HTML5 Canvas
 * so users can test real Tesseract OCR immediately without needing a physical book nearby.
 */
export function generateSampleBookPhotoDataUrl(sample: SampleChapter): string {
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 920;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Paper backdrop
  ctx.fillStyle = '#FBF8F1';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle book page border
  ctx.strokeStyle = '#D6D0C4';
  ctx.lineWidth = 4;
  ctx.strokeRect(36, 36, canvas.width - 72, canvas.height - 72);

  // Chapter header
  ctx.fillStyle = '#1E293B';
  ctx.font = 'bold 40px Georgia, serif';
  ctx.fillText(sample.title, 88, 120);

  ctx.fillStyle = '#94A3B8';
  ctx.fillRect(88, 146, canvas.width - 176, 2);

  // Body lines wrapped neatly
  ctx.fillStyle = '#0F172A';
  ctx.font = '31px Georgia, serif';

  const lines = sample.text.split('\n');
  let y = 215;
  const maxWidth = canvas.width - 176;

  for (const rawLine of lines) {
    const words = rawLine.trim().split(/\s+/);
    let current = '';
    for (const word of words) {
      const test = current ? `${current} ${word}` : word;
      if (ctx.measureText(test).width > maxWidth) {
        ctx.fillText(current, 88, y);
        y += 48;
        current = word;
      } else {
        current = test;
      }
    }
    if (current) {
      ctx.fillText(current, 88, y);
      y += 58;
    }
  }

  return canvas.toDataURL('image/png');
}
