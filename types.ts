
export type Difficulty = 'Fácil' | 'Médio' | 'Difícil';

export interface Option {
  id: string;
  label: string; 
  text: string;
}

export interface Question {
  id: string;
  text: string;
  options: Option[];
  correctOptionId: string;
  comment: string;
  isAI?: boolean;
  institution: string;
  position: string;
  board: string;
  year: string;
  discipline: string;
  topic: string;
  difficulty: Difficulty;
  contestClass: string;
  createdAt: number;
}

export interface QuestionPackage {
  id: string;
  name: string;
  description: string;
  questionIds: string[];
  createdAt: number;
}

export interface UserAttempt {
  id: string;
  questionId: string;
  selectedOptionId: string;
  isCorrect: boolean;
  timestamp: number;
  timeSpent?: number;
  discipline: string;
  topic: string;
  isAI?: boolean;
  userId?: string;
}

export interface Tags {
  institutions: string[];
  positions: string[];
  boards: string[];
  disciplines: string[];
  topics: Record<string, string[]>;
  contestClasses: string[];
  years: string[];
}

export interface AppState {
  questions: Question[];
  packages: QuestionPackage[];
  tags: Tags;
  attempts: UserAttempt[];
}

export interface MissionProgress {
  mission_id: string;
  title?: string | null;
  answered_question_ids: string[];
  seen_question_ids: string[];
  updated_at?: string;
}

export interface SimuladoAnswerRecord {
  question_id: string;
  selected_option: string;
  is_correct: boolean;
  answered_at: string;
  time_spent_ms?: number;
  discipline?: string;
  topic?: string;
}

export type SimuladoSessionStatus = 'in_progress' | 'completed' | 'abandoned';

export interface SimuladoSession {
  id: string;
  user_id: string;
  exam_id: string;
  title: string;
  status: SimuladoSessionStatus;
  config: Record<string, any>;
  question_ids: string[];
  current_index: number;
  answers: Record<string, SimuladoAnswerRecord>;
  duration_seconds: number;
  elapsed_seconds: number;
  remaining_seconds: number | null;
  started_at: string;
  completed_at?: string | null;
  updated_at: string;
}

