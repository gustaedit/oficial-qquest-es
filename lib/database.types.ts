import type { Difficulty, Option } from '../types';

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export interface TrainingFilters {
  board: string;
  disciplines: string[];
  topics: string[];
  year: string;
  difficulty: Difficulty | '';
  institution: string;
  limit: string;
  hideAnswered: boolean;
}

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          email: string | null;
          aluno_name: string | null;
          is_paid: boolean;
          trial_expires_at: string | null;
          expires_at: string | null;
          last_payment_id: string | null;
          plan_type: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          email?: string | null;
          aluno_name?: string | null;
          is_paid?: boolean;
          trial_expires_at?: string | null;
          expires_at?: string | null;
          last_payment_id?: string | null;
          plan_type?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          email?: string | null;
          aluno_name?: string | null;
          is_paid?: boolean;
          trial_expires_at?: string | null;
          expires_at?: string | null;
          last_payment_id?: string | null;
          plan_type?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      payments: {
        Row: {
          id: string;
          user_id: string;
          mp_payment_id: string;
          mp_preference_id: string | null;
          status: string;
          status_detail: string | null;
          amount: number;
          payment_method: string | null;
          paid_at: string | null;
          granted_expires_at: string | null;
          raw_payload: Json | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          mp_payment_id: string;
          mp_preference_id?: string | null;
          status: string;
          status_detail?: string | null;
          amount: number;
          payment_method?: string | null;
          paid_at?: string | null;
          granted_expires_at?: string | null;
          raw_payload?: Json | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          mp_payment_id?: string;
          mp_preference_id?: string | null;
          status?: string;
          status_detail?: string | null;
          amount?: number;
          payment_method?: string | null;
          paid_at?: string | null;
          granted_expires_at?: string | null;
          raw_payload?: Json | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      questions: {
        Row: {
          id: string;
          text: string;
          options: Option[] | Record<string, string> | string;
          correctOptionId: string;
          comment: string;
          isAI: boolean | null;
          institution: string;
          position: string;
          board: string;
          year: string;
          discipline: string;
          topic: string;
          difficulty: string;
          contestClass: string;
          createdAt: number;
        };
        Insert: {
          id: string;
          text: string;
          options: Option[] | Record<string, string> | string;
          correctOptionId: string;
          comment: string;
          isAI?: boolean | null;
          institution: string;
          position: string;
          board: string;
          year: string;
          discipline: string;
          topic: string;
          difficulty: string;
          contestClass: string;
          createdAt: number;
        };
        Update: Partial<Database['public']['Tables']['questions']['Insert']>;
        Relationships: [];
      };
      packages: {
        Row: {
          id: string;
          name: string;
          description: string;
          questionIds: string[] | string;
          year: string | null;
          institution: string | null;
          duration_minutes: number | null;
          createdAt: number;
        };
        Insert: {
          id: string;
          name: string;
          description: string;
          questionIds: string[] | string;
          year?: string | null;
          institution?: string | null;
          duration_minutes?: number | null;
          createdAt: number;
        };
        Update: Partial<Database['public']['Tables']['packages']['Insert']>;
        Relationships: [];
      };
      tags: {
        Row: {
          id: string;
          institutions: string[];
          positions: string[];
          boards: string[];
          disciplines: string[];
          topics: Record<string, string[]>;
          contestClasses: string[];
          years: string[];
        };
        Insert: Database['public']['Tables']['tags']['Row'];
        Update: Partial<Database['public']['Tables']['tags']['Row']>;
        Relationships: [];
      };
      training_scenarios: {
        Row: {
          id: string;
          user_id: string;
          title: string;
          filters: TrainingFilters;
          last_question_index: number;
          answered_question_ids: string[];
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          title: string;
          filters: TrainingFilters;
          last_question_index?: number;
          answered_question_ids?: string[];
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['training_scenarios']['Insert']>;
        Relationships: [];
      };
      question_comments: {
        Row: {
          id: string;
          questionId: string;
          userEmail: string;
          text: string;
          likes: number;
          createdAt: number;
        };
        Insert: {
          id: string;
          questionId: string;
          userEmail: string;
          text: string;
          likes?: number;
          createdAt: number;
        };
        Update: Partial<Database['public']['Tables']['question_comments']['Insert']>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      has_active_access: {
        Args: { uid: string };
        Returns: boolean;
      };
      increment_comment_like: {
        Args: { p_comment_id: string };
        Returns: undefined;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}
