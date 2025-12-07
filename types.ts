
export enum Difficulty {
  Foundation = 'Foundation (Band 4-5)',
  Intermediate = 'Intermediate (Band 5.5-6.5)',
  Advanced = 'Advanced (Band 7+)'
}

export enum Theme {
  Technology = 'Technology & AI',
  Environment = 'Environment & Climate',
  Education = 'Education & Work',
  Culture = 'Culture & Society',
  Health = 'Health & Lifestyle',
  Business = 'Business & Economy',
  Travel = 'Travel & Tourism'
}

export interface FeaturedArticle {
  id: string;
  title: string;
  source: string; // e.g., "The Economist"
  contentEn: string;
  contentZh: string;
  theme: Theme;
  difficulty: Difficulty;
  isFavorite?: boolean;
}

export interface IELTSQuestion {
  id: string;
  question: string;
  questionZh: string; // Added Chinese translation
  topic: string; // "Part 1", "Part 2", etc.
  difficulty: Difficulty;
  suggestedPoints?: string[];
  keywords?: string[];
  answerLogic?: string;
  sampleAnswerEn?: string;
  sampleAnswerZh?: string;
}

export interface PracticeResult {
  id: string;
  questionId: string;
  questionText: string;
  audioBlob: Blob | null;
  score: number; // 0-9
  transcript?: string;
  
  // Detailed Analysis
  transcriptSegments: Array<{
    word: string;
    status: 'good' | 'fair' | 'poor';
  }>;
  
  fluencyFeedback: string;
  pronunciationFeedback: string;
  vocabularyFeedback: string;
  suggestionsZh: string; // Improvement suggestions in Chinese
  
  mistakes: Array<{
    word: string;
    correction: string;
    type: 'pronunciation' | 'grammar' | 'vocabulary';
  }>;
  durationSeconds: number;
  wordCount: number;
  date: string;
}

export interface VocabWord {
  id: string;
  word: string;
  definition: string;
  definitionZh: string;
  pronunciation: string; // IPA
  exampleSentence: string;
  sourceContext: string;
  addedAt: string;
  masteryLevel?: number; // 0 = New, 1 = Hard, 2 = Familiar, 3 = Good, 4 = Mastered
  lastReviewed?: string;
}

export interface ShadowingResult {
  score: number;
  feedbackEn: string;
  feedbackZh: string;
  segments?: Array<{
    word: string;
    status: 'good' | 'poor';
  }>;
}

export type View = 'featured' | 'practice' | 'history' | 'vocab';
