import { SourceLangCode } from '../engine/languages';

export interface OfflineStarterItem {
  id: string;
  title: string;
  category: string;
  lang: SourceLangCode;
  author: string;
  text: string;
}

/**
 * 100% original, freshly written reading passages bundled inside the app
 * so users can read, listen, and translate immediately even without internet.
 */
export const OFFLINE_STARTER_ITEMS: OfflineStarterItem[] = [
  {
    id: 'starter-en-morning',
    title: 'The Quiet Lantern (Short Story)',
    category: 'Story',
    lang: 'en',
    author: 'ReadMaster Originals',
    text: [
      'Chapter 1: The Path to the Hill',
      '',
      'Every evening, when the sun slipped behind the mango grove, young Aarav lit a small brass lantern beside the gate of his village library.',
      'The hill road had no streetlights, and travellers often missed the narrow bend near the dry well.',
      'One rainy Thursday, an old postman paused under the tin roof to shake water from his coat.',
      'Why do you keep that flame burning when almost nobody walks here after dusk, he asked softly.',
      'Aarav smiled and pointed toward a fresh muddy footprint near the step. Because even one person who finds the road home makes the oil worth spending.',
      '',
      'Chapter 2: The Next Winter',
      '',
      'Months later, Aarav returned from school to see three new lanterns hanging along the bend.',
      'Beside the gate sat a folded note wrapped in dry newspaper.',
      'It read: Good light spreads further when more hands hold it. Thank you for showing the first corner.',
    ].join('\n'),
  },
  {
    id: 'starter-en-daily',
    title: 'Everyday English Conversation',
    category: 'Practice',
    lang: 'en',
    author: 'ReadMaster Originals',
    text: [
      'Morning at the Bookshop',
      '',
      'Customer: Good morning. Do you have a simple grammar book for beginners?',
      'Shopkeeper: Yes, we have two good options on the second shelf. Would you like one with short exercises?',
      'Customer: That sounds helpful. I practice reading for twenty minutes every morning.',
      'Shopkeeper: Twenty calm minutes a day works much better than rushing for two hours on Sunday.',
      'Customer: You are right. How much is this workbook?',
      'Shopkeeper: It is one hundred and twenty rupees. Let me wrap it safely for the rain outside.',
    ].join('\n'),
  },
  {
    id: 'starter-en-science',
    title: 'How Seeds Travel Far',
    category: 'Knowledge',
    lang: 'en',
    author: 'ReadMaster Originals',
    text: [
      'Plants cannot walk, yet their seeds often travel across fields, rivers, and valleys.',
      'Some light seeds grow silky wings so the afternoon wind can carry them gently away from the parent tree.',
      'Other seeds ride inside sweet fruits. Birds eat the fruit and drop the hard seed far from where they started.',
      'Near water, hollow shells float like tiny boats until they reach damp soil along a distant bank.',
      'Thanks to these quiet journeys, bare ground slowly turns green again after the dry season.',
    ].join('\n'),
  },
  {
    id: 'starter-en-poem',
    title: 'Two Small Steps (Original Poem)',
    category: 'Poem',
    lang: 'en',
    author: 'ReadMaster Originals',
    text: [
      'Read one line while morning gleams,',
      'Learn one word and build your dreams.',
      'Do not fear a page that looks wide,',
      'Steady effort walks beside.',
      '',
      'When you stumble, pause and smile,',
      'Rest your mind a little while.',
      'Open softly, start once more,',
      'Every step unlocks a door.',
    ].join('\n'),
  },
  {
    id: 'starter-hi-story',
    title: 'ईमानदार कुम्हार (मौलिक कहानी)',
    category: 'Story',
    lang: 'hi',
    author: 'ReadMaster Originals',
    text: [
      'अध्याय 1: मिट्टी का दीया',
      '',
      'एक छोटे से गाँव में गोपाल नाम का मेहनती कुम्हार रहता था।',
      'वह हर रोज़ सुबह नदी किनारे से साफ़ मिट्टी लाकर मजबूत मटके और छोटे दीये बनाता था।',
      'एक दिन बाज़ार में एक ग्राहक ने जल्दी में उसे ज़्यादा रुपये पकड़ा दिए और आगे निकल गया।',
      'गोपाल तुरंत अपना काम छोड़कर उस आदमी के पीछे गया और बाकी पैसे लौटा दिए।',
      'ग्राहक ने खुश होकर कहा कि सच्ची कमाई रुपये से नहीं, भरोसे से बढ़ती है।',
    ].join('\n'),
  },
  {
    id: 'starter-mr-story',
    title: 'खरे परिश्रम (मूळ कथा)',
    category: 'Story',
    lang: 'mr',
    author: 'ReadMaster Originals',
    text: [
      'एका गावात एक लहान वाचनालय होते जिथे दररोज सकाळी मुले वाचायला येत.',
      'मीरा नावाची विद्यार्थिनी रोज एक पान मोठ्याने वाचून नवीन शब्द वहीत लिहायची.',
      'हळूहळू तिचे वाचन आणि उच्चार अधिक स्पष्ट होत गेले.',
      'तिने सर्वांना सांगितले की दररोज थोडे प्रयत्न केल्याने मोठे यश मिळते.',
    ].join('\n'),
  },
  {
    id: 'starter-sa-verse',
    title: 'विद्या और परिश्रम (सरल संस्कृत वाक्य)',
    category: 'Practice',
    lang: 'sa',
    author: 'ReadMaster Originals',
    text: [
      'प्रातः काले पठनं मनसे सुखं ददाति।',
      'प्रतिदिनम् एकं नूतनं शब्दं शिक्षित्वा ज्ञानं वर्धते।',
      'परिश्रमेण कठिनः मार्गः अपि सरलः भवति।',
      'सत्येन धैर्येण च जीवनं प्रकाशमानं भवति।',
    ].join('\n'),
  },
];
