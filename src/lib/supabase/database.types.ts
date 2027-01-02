import type { CulturalRelease, ReleaseSubscription, ReleaseSourceStatus, ReleaseDelivery, ReleaseDeliveryClaim } from "@/lib/releases/types";

// Keep hand-maintained checked domain unions for only the new release tables.
type ReleaseDatabaseRow = { [K in keyof CulturalRelease]: CulturalRelease[K] } & { synopsis_language: string | null };
type ReleaseSubscriptionRow = { [K in keyof ReleaseSubscription]: ReleaseSubscription[K] };
type ReleaseSourceStatusRow = { [K in keyof ReleaseSourceStatus]: ReleaseSourceStatus[K] };
type ReleaseDeliveryRow = { [K in keyof ReleaseDelivery]: ReleaseDelivery[K] };

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

type HomeWork = { item_type: "book" | "movie" | "series"; item_id: string }
type HomeLetter = HomeWork & { recipient_id: string; body: string }
type HomeChoice = HomeWork & { day: string; kind: "answer" | "duel"; body: string }

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      home_letters: {
        Row: HomeLetter & { id: string; sender_id: string; opened: boolean; thanked: boolean; created_at: string }
        Insert: HomeLetter
        Update: { opened?: boolean; thanked?: boolean }
        Relationships: []
      }
      home_choices: {
        Row: HomeChoice & { user_id: string }
        Insert: HomeChoice
        Update: Partial<HomeChoice>
        Relationships: []
      }
      comparison_group_members: {
        Row: { group_id: string; id: string; position: number; user_id: string }
        Insert: { group_id: string; id?: string; position: number; user_id: string }
        Update: { group_id?: string; id?: string; position?: number; user_id?: string }
        Relationships: [{
          foreignKeyName: "comparison_group_members_group_id_fkey"
          columns: ["group_id"]
          isOneToOne: false
          referencedRelation: "comparison_groups"
          referencedColumns: ["id"]
        }]
      }
      comparison_groups: {
        Row: { created_at: string; id: string; name: string; owner_id: string; revision: number; updated_at: string }
        Insert: { created_at?: string; id?: string; name: string; owner_id?: string; revision?: number; updated_at?: string }
        Update: { created_at?: string; id?: string; name?: string; owner_id?: string; revision?: number; updated_at?: string }
        Relationships: []
      }
      cultural_releases: {
        Row: ReleaseDatabaseRow
        Insert: Pick<ReleaseDatabaseRow, "work_key" | "source" | "source_key" | "item_type" | "modality" | "market" | "title" | "source_name" | "source_url"> & Partial<ReleaseDatabaseRow>
        Update: Partial<ReleaseDatabaseRow>
        Relationships: [
          { foreignKeyName: "cultural_releases_book_id_fkey"; columns: ["book_id"]; isOneToOne: false; referencedRelation: "books"; referencedColumns: ["id"] },
          { foreignKeyName: "cultural_releases_movie_id_fkey"; columns: ["movie_id"]; isOneToOne: false; referencedRelation: "movies"; referencedColumns: ["id"] },
          { foreignKeyName: "cultural_releases_series_id_fkey"; columns: ["series_id"]; isOneToOne: false; referencedRelation: "series"; referencedColumns: ["id"] },
          { foreignKeyName: "cultural_releases_book_edition_id_fkey"; columns: ["book_edition_id"]; isOneToOne: false; referencedRelation: "book_editions"; referencedColumns: ["id"] },
        ]
      }
      release_subscriptions: {
        Row: ReleaseSubscriptionRow
        Insert: Pick<ReleaseSubscriptionRow, "user_id" | "release_id" | "baseline_revision"> & Partial<ReleaseSubscriptionRow>
        Update: Partial<ReleaseSubscriptionRow>
        Relationships: [
          { foreignKeyName: "release_subscriptions_release_id_fkey"; columns: ["release_id"]; isOneToOne: false; referencedRelation: "cultural_releases"; referencedColumns: ["id"] },
        ]
      }
      release_sync_state: {
        Row: ReleaseSourceStatusRow
        Insert: Pick<ReleaseSourceStatusRow, "source"> & Partial<ReleaseSourceStatusRow>
        Update: Partial<ReleaseSourceStatusRow>
        Relationships: []
      }
      release_deliveries: {
        Row: ReleaseDeliveryRow
        Insert: Pick<ReleaseDeliveryRow, "release_id" | "user_id" | "release_revision" | "reason" | "consent_generation"> & Partial<ReleaseDeliveryRow>
        Update: Partial<ReleaseDeliveryRow>
        Relationships: [
          { foreignKeyName: "release_deliveries_release_id_fkey"; columns: ["release_id"]; isOneToOne: false; referencedRelation: "cultural_releases"; referencedColumns: ["id"] },
          { foreignKeyName: "release_deliveries_notification_id_fkey"; columns: ["notification_id"]; isOneToOne: false; referencedRelation: "notifications"; referencedColumns: ["id"] },
        ]
      }
      archive_import_decisions: {
        Row: {
          decision: string
          job_id: string
          ordinal: number
          result: Json
          user_id: string
          version: string
        }
        Insert: {
          decision: string
          job_id: string
          ordinal: number
          result: Json
          user_id: string
          version: string
        }
        Update: {
          decision?: string
          job_id?: string
          ordinal?: number
          result?: Json
          user_id?: string
          version?: string
        }
        Relationships: [
          {
            foreignKeyName: "archive_import_decisions_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "archive_imports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "archive_import_decisions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profile_identities"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "archive_import_decisions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      archive_import_effects: {
        Row: {
          after_row: Json
          before_row: Json | null
          job_id: string
          pass_id: string
          reverted: boolean
          user_id: string
        }
        Insert: {
          after_row: Json
          before_row?: Json | null
          job_id: string
          pass_id: string
          reverted?: boolean
          user_id: string
        }
        Update: {
          after_row?: Json
          before_row?: Json | null
          job_id?: string
          pass_id?: string
          reverted?: boolean
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "archive_import_effects_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "archive_imports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "archive_import_effects_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profile_identities"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "archive_import_effects_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      archive_import_items: {
        Row: {
          attempts: number
          candidates: Json
          item_id: string | null
          job_id: string
          message: string | null
          ordinal: number
          payload: Json
          state: string
          user_id: string
        }
        Insert: {
          attempts?: number
          candidates?: Json
          item_id?: string | null
          job_id: string
          message?: string | null
          ordinal: number
          payload: Json
          state?: string
          user_id: string
        }
        Update: {
          attempts?: number
          candidates?: Json
          item_id?: string | null
          job_id?: string
          message?: string | null
          ordinal?: number
          payload?: Json
          state?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "archive_import_items_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "movies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "archive_import_items_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "archive_imports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "archive_import_items_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profile_identities"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "archive_import_items_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      archive_import_sources: {
        Row: {
          association_job: string | null
          fill_only: boolean
          pass_id: string | null
          snapshot: Json
          source_key: string
          user_id: string
        }
        Insert: {
          association_job?: string | null
          fill_only?: boolean
          pass_id?: string | null
          snapshot: Json
          source_key: string
          user_id: string
        }
        Update: {
          association_job?: string | null
          fill_only?: boolean
          pass_id?: string | null
          snapshot?: Json
          source_key?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "archive_import_sources_association_job_fkey"
            columns: ["association_job"]
            isOneToOne: false
            referencedRelation: "archive_imports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "archive_import_sources_pass_id_fkey"
            columns: ["pass_id"]
            isOneToOne: false
            referencedRelation: "pass_reviews"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "archive_import_sources_pass_id_fkey"
            columns: ["pass_id"]
            isOneToOne: false
            referencedRelation: "passes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "archive_import_sources_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profile_identities"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "archive_import_sources_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      archive_imports: {
        Row: {
          analysis: Json
          announce: boolean
          announcement_snapshot: Json | null
          created_at: string
          fingerprint: string
          id: string
          is_public: boolean
          state: string
          undo_conflicts: number
          user_id: string
        }
        Insert: {
          analysis: Json
          announce?: boolean
          announcement_snapshot?: Json | null
          created_at?: string
          fingerprint: string
          id?: string
          is_public?: boolean
          state?: string
          undo_conflicts?: number
          user_id: string
        }
        Update: {
          analysis?: Json
          announce?: boolean
          announcement_snapshot?: Json | null
          created_at?: string
          fingerprint?: string
          id?: string
          is_public?: boolean
          state?: string
          undo_conflicts?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "archive_imports_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profile_identities"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "archive_imports_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      book_editions: {
        Row: {
          book_id: string
          cover_url: string | null
          created_at: string
          created_by: string | null
          id: string
          is_primary: boolean
          isbn: string | null
          label: string
          language: string | null
          published_year: number | null
          publisher: string | null
          total_pages: number | null
        }
        Insert: {
          book_id: string
          cover_url?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_primary?: boolean
          isbn?: string | null
          label: string
          language?: string | null
          published_year?: number | null
          publisher?: string | null
          total_pages?: number | null
        }
        Update: {
          book_id?: string
          cover_url?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_primary?: boolean
          isbn?: string | null
          label?: string
          language?: string | null
          published_year?: number | null
          publisher?: string | null
          total_pages?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "book_editions_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "books"
            referencedColumns: ["id"]
          },
        ]
      }
      books: {
        Row: {
          author: string | null
          cover_url: string | null
          created_at: string
          editions_synced_at: string | null
          genres: string[] | null
          google_books_volume_id: string | null
          hydrated_at: string | null
          id: string
          isbn: string | null
          openlibrary_work_key: string | null
          published_year: number | null
          publisher: string | null
          repr_meta: Json | null
          synopsis: string | null
          title: string | null
          total_pages: number | null
          wikidata_id: string | null
        }
        Insert: {
          author?: string | null
          cover_url?: string | null
          created_at?: string
          editions_synced_at?: string | null
          genres?: string[] | null
          google_books_volume_id?: string | null
          hydrated_at?: string | null
          id?: string
          isbn?: string | null
          openlibrary_work_key?: string | null
          published_year?: number | null
          publisher?: string | null
          repr_meta?: Json | null
          synopsis?: string | null
          title?: string | null
          total_pages?: number | null
          wikidata_id?: string | null
        }
        Update: {
          author?: string | null
          cover_url?: string | null
          created_at?: string
          editions_synced_at?: string | null
          genres?: string[] | null
          google_books_volume_id?: string | null
          hydrated_at?: string | null
          id?: string
          isbn?: string | null
          openlibrary_work_key?: string | null
          published_year?: number | null
          publisher?: string | null
          repr_meta?: Json | null
          synopsis?: string | null
          title?: string | null
          total_pages?: number | null
          wikidata_id?: string | null
        }
        Relationships: []
      }
      challenges: {
        Row: {
          archived_at: string | null
          created_at: string
          criteria: Json
          end_date: string
          id: string
          item_type: Database["public"]["Enums"]["item_type"] | null
          name: string
          start_date: string
          target_count: number
          user_id: string
        }
        Insert: {
          archived_at?: string | null
          created_at?: string
          criteria?: Json
          end_date: string
          id?: string
          item_type?: Database["public"]["Enums"]["item_type"] | null
          name: string
          start_date: string
          target_count: number
          user_id: string
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          criteria?: Json
          end_date?: string
          id?: string
          item_type?: Database["public"]["Enums"]["item_type"] | null
          name?: string
          start_date?: string
          target_count?: number
          user_id?: string
        }
        Relationships: []
      }
      club_activities: {
        Row: {
          club_id: string
          config: Json | null
          created_at: string
          created_by: string
          description: string | null
          ends_at: string | null
          ends_on: string | null
          event_state: Database["public"]["Enums"]["club_event_state"]
          event_timezone: string
          event_type: Database["public"]["Enums"]["club_event_type"]
          id: string
          kind: Database["public"]["Enums"]["activity_kind"]
          location: string | null
          modality: Database["public"]["Enums"]["event_modality"] | null
          online_url: string | null
          spawned_from_activity_id: string | null
          spawned_from_item_id: string | null
          spawned_from_item_type:
            | Database["public"]["Enums"]["item_type"]
            | null
          starts_at: string | null
          starts_on: string | null
          status: Database["public"]["Enums"]["activity_status"]
          title: string
          updated_at: string | null
        }
        Insert: {
          club_id: string
          config?: Json | null
          created_at?: string
          created_by: string
          description?: string | null
          ends_at?: string | null
          ends_on?: string | null
          event_state?: Database["public"]["Enums"]["club_event_state"]
          event_timezone?: string
          event_type?: Database["public"]["Enums"]["club_event_type"]
          id?: string
          kind: Database["public"]["Enums"]["activity_kind"]
          location?: string | null
          modality?: Database["public"]["Enums"]["event_modality"] | null
          online_url?: string | null
          spawned_from_activity_id?: string | null
          spawned_from_item_id?: string | null
          spawned_from_item_type?:
            | Database["public"]["Enums"]["item_type"]
            | null
          starts_at?: string | null
          starts_on?: string | null
          status?: Database["public"]["Enums"]["activity_status"]
          title: string
          updated_at?: string | null
        }
        Update: {
          club_id?: string
          config?: Json | null
          created_at?: string
          created_by?: string
          description?: string | null
          ends_at?: string | null
          ends_on?: string | null
          event_state?: Database["public"]["Enums"]["club_event_state"]
          event_timezone?: string
          event_type?: Database["public"]["Enums"]["club_event_type"]
          id?: string
          kind?: Database["public"]["Enums"]["activity_kind"]
          location?: string | null
          modality?: Database["public"]["Enums"]["event_modality"] | null
          online_url?: string | null
          spawned_from_activity_id?: string | null
          spawned_from_item_id?: string | null
          spawned_from_item_type?:
            | Database["public"]["Enums"]["item_type"]
            | null
          starts_at?: string | null
          starts_on?: string | null
          status?: Database["public"]["Enums"]["activity_status"]
          title?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "club_activities_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "club_identities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_activities_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "club_stats"
            referencedColumns: ["club_id"]
          },
          {
            foreignKeyName: "club_activities_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_activities_spawned_from_activity_id_fkey"
            columns: ["spawned_from_activity_id"]
            isOneToOne: false
            referencedRelation: "club_activities"
            referencedColumns: ["id"]
          },
        ]
      }
      club_activity_checkpoint_reads: {
        Row: {
          checkpoint_id: string
          reached_at: string
          user_id: string
        }
        Insert: {
          checkpoint_id: string
          reached_at?: string
          user_id: string
        }
        Update: {
          checkpoint_id?: string
          reached_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_activity_checkpoint_reads_checkpoint_id_fkey"
            columns: ["checkpoint_id"]
            isOneToOne: false
            referencedRelation: "club_activity_checkpoints"
            referencedColumns: ["id"]
          },
        ]
      }
      club_activity_checkpoints: {
        Row: {
          activity_id: string
          created_at: string
          created_by: string
          due_on: string | null
          id: string
          label: string
          order: number
          position: Json
        }
        Insert: {
          activity_id: string
          created_at?: string
          created_by: string
          due_on?: string | null
          id?: string
          label: string
          order: number
          position: Json
        }
        Update: {
          activity_id?: string
          created_at?: string
          created_by?: string
          due_on?: string | null
          id?: string
          label?: string
          order?: number
          position?: Json
        }
        Relationships: [
          {
            foreignKeyName: "club_activity_checkpoints_activity_id_fkey"
            columns: ["activity_id"]
            isOneToOne: false
            referencedRelation: "club_activities"
            referencedColumns: ["id"]
          },
        ]
      }
      club_activity_items: {
        Row: {
          activity_id: string
          added_by: string
          created_at: string
          id: string
          item_id: string
          item_type: Database["public"]["Enums"]["item_type"]
          position: number
        }
        Insert: {
          activity_id: string
          added_by: string
          created_at?: string
          id?: string
          item_id: string
          item_type: Database["public"]["Enums"]["item_type"]
          position: number
        }
        Update: {
          activity_id?: string
          added_by?: string
          created_at?: string
          id?: string
          item_id?: string
          item_type?: Database["public"]["Enums"]["item_type"]
          position?: number
        }
        Relationships: [
          {
            foreignKeyName: "club_activity_items_activity_id_fkey"
            columns: ["activity_id"]
            isOneToOne: false
            referencedRelation: "club_activities"
            referencedColumns: ["id"]
          },
        ]
      }
      club_activity_opinions: {
        Row: {
          activity_id: string
          comment: string | null
          created_at: string
          item_id: string
          item_type: Database["public"]["Enums"]["item_type"]
          rating: number | null
          user_id: string
        }
        Insert: {
          activity_id: string
          comment?: string | null
          created_at?: string
          item_id: string
          item_type: Database["public"]["Enums"]["item_type"]
          rating?: number | null
          user_id: string
        }
        Update: {
          activity_id?: string
          comment?: string | null
          created_at?: string
          item_id?: string
          item_type?: Database["public"]["Enums"]["item_type"]
          rating?: number | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_activity_opinions_activity_id_fkey"
            columns: ["activity_id"]
            isOneToOne: false
            referencedRelation: "club_activities"
            referencedColumns: ["id"]
          },
        ]
      }
      club_activity_participants: {
        Row: {
          activity_id: string
          joined_at: string
          user_id: string
        }
        Insert: {
          activity_id: string
          joined_at?: string
          user_id: string
        }
        Update: {
          activity_id?: string
          joined_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_activity_participants_activity_id_fkey"
            columns: ["activity_id"]
            isOneToOne: false
            referencedRelation: "club_activities"
            referencedColumns: ["id"]
          },
        ]
      }
      club_activity_placements: {
        Row: {
          activity_id: string
          created_at: string
          item_id: string
          item_type: Database["public"]["Enums"]["item_type"]
          position: number
          tier: string
          user_id: string
        }
        Insert: {
          activity_id: string
          created_at?: string
          item_id: string
          item_type: Database["public"]["Enums"]["item_type"]
          position: number
          tier: string
          user_id: string
        }
        Update: {
          activity_id?: string
          created_at?: string
          item_id?: string
          item_type?: Database["public"]["Enums"]["item_type"]
          position?: number
          tier?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_activity_placements_activity_id_fkey"
            columns: ["activity_id"]
            isOneToOne: false
            referencedRelation: "club_activities"
            referencedColumns: ["id"]
          },
        ]
      }
      club_event_followers: {
        Row: {
          activity_id: string
          followed_at: string
          remind_minutes_before: number | null
          reminded_at: string | null
          reminder_due_at: string | null
          user_id: string
        }
        Insert: {
          activity_id: string
          followed_at?: string
          remind_minutes_before?: number | null
          reminded_at?: string | null
          reminder_due_at?: string | null
          user_id: string
        }
        Update: {
          activity_id?: string
          followed_at?: string
          remind_minutes_before?: number | null
          reminded_at?: string | null
          reminder_due_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_event_followers_activity_id_fkey"
            columns: ["activity_id"]
            isOneToOne: false
            referencedRelation: "club_activities"
            referencedColumns: ["id"]
          },
        ]
      }
      club_members: {
        Row: {
          club_id: string
          joined_at: string
          role: Database["public"]["Enums"]["club_role"]
          status: Database["public"]["Enums"]["club_member_status"]
          user_id: string
        }
        Insert: {
          club_id: string
          joined_at?: string
          role?: Database["public"]["Enums"]["club_role"]
          status?: Database["public"]["Enums"]["club_member_status"]
          user_id: string
        }
        Update: {
          club_id?: string
          joined_at?: string
          role?: Database["public"]["Enums"]["club_role"]
          status?: Database["public"]["Enums"]["club_member_status"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_members_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "club_identities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_members_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "club_stats"
            referencedColumns: ["club_id"]
          },
          {
            foreignKeyName: "club_members_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_poll_options: {
        Row: {
          id: string
          label: string
          position: number
          post_id: string
        }
        Insert: {
          id?: string
          label: string
          position: number
          post_id: string
        }
        Update: {
          id?: string
          label?: string
          position?: number
          post_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_poll_options_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "club_posts"
            referencedColumns: ["id"]
          },
        ]
      }
      club_poll_votes: {
        Row: {
          option_id: string
          post_id: string
          user_id: string
          voted_at: string
        }
        Insert: {
          option_id: string
          post_id: string
          user_id: string
          voted_at?: string
        }
        Update: {
          option_id?: string
          post_id?: string
          user_id?: string
          voted_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_poll_votes_option_id_fkey"
            columns: ["option_id"]
            isOneToOne: false
            referencedRelation: "club_poll_options"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_poll_votes_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "club_posts"
            referencedColumns: ["id"]
          },
        ]
      }
      club_posts: {
        Row: {
          author_id: string
          body: string
          club_id: string
          created_at: string
          id: string
          kind: Database["public"]["Enums"]["club_post_kind"]
          poll_ends_at: string | null
          ref: Json | null
        }
        Insert: {
          author_id: string
          body: string
          club_id: string
          created_at?: string
          id?: string
          kind: Database["public"]["Enums"]["club_post_kind"]
          poll_ends_at?: string | null
          ref?: Json | null
        }
        Update: {
          author_id?: string
          body?: string
          club_id?: string
          created_at?: string
          id?: string
          kind?: Database["public"]["Enums"]["club_post_kind"]
          poll_ends_at?: string | null
          ref?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "club_posts_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "club_identities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_posts_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "club_stats"
            referencedColumns: ["club_id"]
          },
          {
            foreignKeyName: "club_posts_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_reads: {
        Row: {
          club_id: string
          last_read_at: string
          user_id: string
        }
        Insert: {
          club_id: string
          last_read_at?: string
          user_id: string
        }
        Update: {
          club_id?: string
          last_read_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_reads_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "club_identities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_reads_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "club_stats"
            referencedColumns: ["club_id"]
          },
          {
            foreignKeyName: "club_reads_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      club_rounds: {
        Row: {
          author_id: string | null
          club_id: string
          created_at: string
          id: string
          item_id: string | null
          item_type: Database["public"]["Enums"]["item_type"] | null
          period_key: string
          prompt: string
        }
        Insert: {
          author_id?: string | null
          club_id: string
          created_at?: string
          id?: string
          item_id?: string | null
          item_type?: Database["public"]["Enums"]["item_type"] | null
          period_key: string
          prompt: string
        }
        Update: {
          author_id?: string | null
          club_id?: string
          created_at?: string
          id?: string
          item_id?: string | null
          item_type?: Database["public"]["Enums"]["item_type"] | null
          period_key?: string
          prompt?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_rounds_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "club_identities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_rounds_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "club_stats"
            referencedColumns: ["club_id"]
          },
          {
            foreignKeyName: "club_rounds_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      clubs: {
        Row: {
          cover_url: string | null
          created_at: string
          description: string | null
          id: string
          name: string
          owner_id: string
          slug: string
          visibility: Database["public"]["Enums"]["club_visibility"]
        }
        Insert: {
          cover_url?: string | null
          created_at?: string
          description?: string | null
          id?: string
          name: string
          owner_id: string
          slug: string
          visibility?: Database["public"]["Enums"]["club_visibility"]
        }
        Update: {
          cover_url?: string | null
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          owner_id?: string
          slug?: string
          visibility?: Database["public"]["Enums"]["club_visibility"]
        }
        Relationships: []
      }
      collection_items: {
        Row: {
          added_at: string
          collection_id: string
          item_id: string
          item_type: Database["public"]["Enums"]["item_type"]
          position: number
        }
        Insert: {
          added_at?: string
          collection_id: string
          item_id: string
          item_type: Database["public"]["Enums"]["item_type"]
          position?: number
        }
        Update: {
          added_at?: string
          collection_id?: string
          item_id?: string
          item_type?: Database["public"]["Enums"]["item_type"]
          position?: number
        }
        Relationships: [
          {
            foreignKeyName: "collection_items_collection_id_fkey"
            columns: ["collection_id"]
            isOneToOne: false
            referencedRelation: "collections"
            referencedColumns: ["id"]
          },
        ]
      }
      collections: {
        Row: {
          created_at: string
          description: string | null
          id: string
          is_sorteable: boolean
          name: string
          position: number
          updated_at: string
          user_id: string
          visibility: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          is_sorteable?: boolean
          name: string
          position?: number
          updated_at?: string
          user_id: string
          visibility?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          is_sorteable?: boolean
          name?: string
          position?: number
          updated_at?: string
          user_id?: string
          visibility?: string
        }
        Relationships: []
      }
      comments: {
        Row: {
          audio_duration_ms: number | null
          audio_path: string | null
          audio_peaks: number[] | null
          author_id: string
          body: string
          created_at: string
          edited_at: string | null
          id: string
          interaction_target_id: string
          is_spoiler: boolean
          parent_id: string | null
          pinned: boolean
        }
        Insert: {
          audio_duration_ms?: number | null
          audio_path?: string | null
          audio_peaks?: number[] | null
          author_id: string
          body: string
          created_at?: string
          edited_at?: string | null
          id?: string
          interaction_target_id: string
          is_spoiler?: boolean
          parent_id?: string | null
          pinned?: boolean
        }
        Update: {
          audio_duration_ms?: number | null
          audio_path?: string | null
          audio_peaks?: number[] | null
          author_id?: string
          body?: string
          created_at?: string
          edited_at?: string | null
          id?: string
          interaction_target_id?: string
          is_spoiler?: boolean
          parent_id?: string | null
          pinned?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "comments_interaction_target_id_fkey"
            columns: ["interaction_target_id"]
            isOneToOne: false
            referencedRelation: "interaction_targets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comments_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "comments"
            referencedColumns: ["id"]
          },
        ]
      }
      content_reports: {
        Row: {
          created_at: string
          details: string | null
          id: string
          reason: Database["public"]["Enums"]["content_report_reason"]
          reported_user_id: string | null
          reporter_id: string
          resolution_note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          snapshot: Json
          status: string
          target_deleted_at: string | null
          target_id: string
          target_type: Database["public"]["Enums"]["target_kind"]
        }
        Insert: {
          created_at?: string
          details?: string | null
          id?: string
          reason: Database["public"]["Enums"]["content_report_reason"]
          reported_user_id?: string | null
          reporter_id: string
          resolution_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          snapshot: Json
          status?: string
          target_deleted_at?: string | null
          target_id: string
          target_type: Database["public"]["Enums"]["target_kind"]
        }
        Update: {
          created_at?: string
          details?: string | null
          id?: string
          reason?: Database["public"]["Enums"]["content_report_reason"]
          reported_user_id?: string | null
          reporter_id?: string
          resolution_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          snapshot?: Json
          status?: string
          target_deleted_at?: string | null
          target_id?: string
          target_type?: Database["public"]["Enums"]["target_kind"]
        }
        Relationships: []
      }
      credits: {
        Row: {
          billing_order: number | null
          character: string | null
          created_at: string
          id: string
          item_id: string
          item_type: Database["public"]["Enums"]["item_type"]
          person_id: string
          role: string
        }
        Insert: {
          billing_order?: number | null
          character?: string | null
          created_at?: string
          id?: string
          item_id: string
          item_type: Database["public"]["Enums"]["item_type"]
          person_id: string
          role: string
        }
        Update: {
          billing_order?: number | null
          character?: string | null
          created_at?: string
          id?: string
          item_id?: string
          item_type?: Database["public"]["Enums"]["item_type"]
          person_id?: string
          role?: string
        }
        Relationships: [
          {
            foreignKeyName: "credits_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
        ]
      }
      episode_watches: {
        Row: {
          created_at: string
          episode_number: number
          id: string
          pass_id: string | null
          rating: number | null
          review: string | null
          review_is_spoiler: boolean
          season_number: number
          series_id: string
          updated_at: string
          user_id: string
          watched_on: string
        }
        Insert: {
          created_at?: string
          episode_number: number
          id?: string
          pass_id?: string | null
          rating?: number | null
          review?: string | null
          review_is_spoiler?: boolean
          season_number: number
          series_id: string
          updated_at?: string
          user_id: string
          watched_on?: string
        }
        Update: {
          created_at?: string
          episode_number?: number
          id?: string
          pass_id?: string | null
          rating?: number | null
          review?: string | null
          review_is_spoiler?: boolean
          season_number?: number
          series_id?: string
          updated_at?: string
          user_id?: string
          watched_on?: string
        }
        Relationships: [
          {
            foreignKeyName: "episode_watches_pass_id_fkey"
            columns: ["pass_id"]
            isOneToOne: false
            referencedRelation: "pass_reviews"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "episode_watches_pass_id_fkey"
            columns: ["pass_id"]
            isOneToOne: false
            referencedRelation: "passes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "episode_watches_series_id_fkey"
            columns: ["series_id"]
            isOneToOne: false
            referencedRelation: "series"
            referencedColumns: ["id"]
          },
        ]
      }
      follows: {
        Row: {
          created_at: string
          followee_id: string
          follower_id: string
          notify_events: string[]
          status: Database["public"]["Enums"]["follow_status"]
        }
        Insert: {
          created_at?: string
          followee_id: string
          follower_id: string
          notify_events?: string[]
          status?: Database["public"]["Enums"]["follow_status"]
        }
        Update: {
          created_at?: string
          followee_id?: string
          follower_id?: string
          notify_events?: string[]
          status?: Database["public"]["Enums"]["follow_status"]
        }
        Relationships: []
      }
      interaction_targets: {
        Row: {
          audience_id: string
          audience_kind: Database["public"]["Enums"]["interaction_audience_kind"]
          comment_notification_type:
            | Database["public"]["Enums"]["notification_type"]
            | null
          commentable: boolean
          href: string
          id: string
          kind: Database["public"]["Enums"]["target_kind"]
          owner_id: string
          reactable: boolean
          reaction_notification_type:
            | Database["public"]["Enums"]["notification_type"]
            | null
          source_id: string
        }
        Insert: {
          audience_id: string
          audience_kind: Database["public"]["Enums"]["interaction_audience_kind"]
          comment_notification_type?:
            | Database["public"]["Enums"]["notification_type"]
            | null
          commentable: boolean
          href: string
          id?: string
          kind: Database["public"]["Enums"]["target_kind"]
          owner_id: string
          reactable: boolean
          reaction_notification_type?:
            | Database["public"]["Enums"]["notification_type"]
            | null
          source_id: string
        }
        Update: {
          audience_id?: string
          audience_kind?: Database["public"]["Enums"]["interaction_audience_kind"]
          comment_notification_type?:
            | Database["public"]["Enums"]["notification_type"]
            | null
          commentable?: boolean
          href?: string
          id?: string
          kind?: Database["public"]["Enums"]["target_kind"]
          owner_id?: string
          reactable?: boolean
          reaction_notification_type?:
            | Database["public"]["Enums"]["notification_type"]
            | null
          source_id?: string
        }
        Relationships: []
      }
      joint_viewing_members: {
        Row: {
          invited_at: string
          pass_id: string | null
          responded_at: string | null
          status: string
          user_id: string
          viewing_id: string
        }
        Insert: {
          invited_at?: string
          pass_id?: string | null
          responded_at?: string | null
          status: string
          user_id: string
          viewing_id: string
        }
        Update: {
          invited_at?: string
          pass_id?: string | null
          responded_at?: string | null
          status?: string
          user_id?: string
          viewing_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "joint_viewing_members_pass_id_fkey"
            columns: ["pass_id"]
            isOneToOne: true
            referencedRelation: "passes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "joint_viewing_members_viewing_id_fkey"
            columns: ["viewing_id"]
            isOneToOne: false
            referencedRelation: "joint_viewings"
            referencedColumns: ["id"]
          },
        ]
      }
      joint_viewings: {
        Row: {
          created_at: string
          created_by: string
          id: string
          item_id: string
          item_type: Database["public"]["Enums"]["item_type"]
          watched_on: string | null
        }
        Insert: {
          created_at?: string
          created_by: string
          id?: string
          item_id: string
          item_type: Database["public"]["Enums"]["item_type"]
          watched_on?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          item_id?: string
          item_type?: Database["public"]["Enums"]["item_type"]
          watched_on?: string | null
        }
        Relationships: []
      }
      library_entries: {
        Row: {
          created_at: string
          id: string
          item_id: string
          item_type: Database["public"]["Enums"]["item_type"]
          notes: string | null
          pinned_order: number | null
          position: Json
          rating: number | null
          started_at: string | null
          status: Database["public"]["Enums"]["media_status"]
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          item_id: string
          item_type: Database["public"]["Enums"]["item_type"]
          notes?: string | null
          pinned_order?: number | null
          position?: Json
          rating?: number | null
          started_at?: string | null
          status?: Database["public"]["Enums"]["media_status"]
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          item_id?: string
          item_type?: Database["public"]["Enums"]["item_type"]
          notes?: string | null
          pinned_order?: number | null
          position?: Json
          rating?: number | null
          started_at?: string | null
          status?: Database["public"]["Enums"]["media_status"]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      margin_note_encounters: {
        Row: {
          found_at: string
          found_via: Database["public"]["Enums"]["margin_found_via"]
          id: string
          note_id: string
          notified_at: string | null
          reader_id: string
          seen_at: string | null
        }
        Insert: {
          found_at?: string
          found_via: Database["public"]["Enums"]["margin_found_via"]
          id?: string
          note_id: string
          notified_at?: string | null
          reader_id: string
          seen_at?: string | null
        }
        Update: {
          found_at?: string
          found_via?: Database["public"]["Enums"]["margin_found_via"]
          id?: string
          note_id?: string
          notified_at?: string | null
          reader_id?: string
          seen_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "margin_note_encounters_note_id_fkey"
            columns: ["note_id"]
            isOneToOne: false
            referencedRelation: "margin_notes"
            referencedColumns: ["id"]
          },
        ]
      }
      margin_notes: {
        Row: {
          anchor: Json
          audience: Database["public"]["Enums"]["margin_audience"]
          author_id: string
          body: string
          chapter_label: string | null
          created_at: string
          edited_at: string | null
          id: string
          is_spoiler: boolean
          item_id: string
          item_type: Database["public"]["Enums"]["item_type"]
          recipient_id: string | null
        }
        Insert: {
          anchor: Json
          audience: Database["public"]["Enums"]["margin_audience"]
          author_id?: string
          body: string
          chapter_label?: string | null
          created_at?: string
          edited_at?: string | null
          id?: string
          is_spoiler?: boolean
          item_id: string
          item_type: Database["public"]["Enums"]["item_type"]
          recipient_id?: string | null
        }
        Update: {
          anchor?: Json
          audience?: Database["public"]["Enums"]["margin_audience"]
          author_id?: string
          body?: string
          chapter_label?: string | null
          created_at?: string
          edited_at?: string | null
          id?: string
          is_spoiler?: boolean
          item_id?: string
          item_type?: Database["public"]["Enums"]["item_type"]
          recipient_id?: string | null
        }
        Relationships: []
      }
      movie_versions: {
        Row: {
          created_at: string
          created_by: string | null
          duration_minutes: number | null
          id: string
          is_primary: boolean
          label: string
          movie_id: string
          release_year: number | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          duration_minutes?: number | null
          id?: string
          is_primary?: boolean
          label: string
          movie_id: string
          release_year?: number | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          duration_minutes?: number | null
          id?: string
          is_primary?: boolean
          label?: string
          movie_id?: string
          release_year?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "movie_versions_movie_id_fkey"
            columns: ["movie_id"]
            isOneToOne: false
            referencedRelation: "movies"
            referencedColumns: ["id"]
          },
        ]
      }
      movies: {
        Row: {
          backdrop_url: string | null
          cover_url: string | null
          created_at: string
          director: string | null
          duration_minutes: number | null
          genres: string[] | null
          hydrated_at: string | null
          id: string
          original_title: string | null
          release_year: number | null
          synopsis: string | null
          title: string | null
          tmdb_id: number | null
        }
        Insert: {
          backdrop_url?: string | null
          cover_url?: string | null
          created_at?: string
          director?: string | null
          duration_minutes?: number | null
          genres?: string[] | null
          hydrated_at?: string | null
          id?: string
          original_title?: string | null
          release_year?: number | null
          synopsis?: string | null
          title?: string | null
          tmdb_id?: number | null
        }
        Update: {
          backdrop_url?: string | null
          cover_url?: string | null
          created_at?: string
          director?: string | null
          duration_minutes?: number | null
          genres?: string[] | null
          hydrated_at?: string | null
          id?: string
          original_title?: string | null
          release_year?: number | null
          synopsis?: string | null
          title?: string | null
          tmdb_id?: number | null
        }
        Relationships: []
      }
      notes: {
        Row: {
          body: string
          created_at: string
          id: string
          is_favorite: boolean
          is_public: boolean
          is_spoiler: boolean
          item_id: string
          item_type: Database["public"]["Enums"]["item_type"]
          kind: string
          meta: Json
          parent_note_id: string | null
          pass_id: string | null
          position: Json | null
          session_id: string | null
          user_id: string
        }
        Insert: {
          body: string
          created_at?: string
          id?: string
          is_favorite?: boolean
          is_public?: boolean
          is_spoiler?: boolean
          item_id: string
          item_type: Database["public"]["Enums"]["item_type"]
          kind: string
          meta?: Json
          parent_note_id?: string | null
          pass_id?: string | null
          position?: Json | null
          session_id?: string | null
          user_id: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          is_favorite?: boolean
          is_public?: boolean
          is_spoiler?: boolean
          item_id?: string
          item_type?: Database["public"]["Enums"]["item_type"]
          kind?: string
          meta?: Json
          parent_note_id?: string | null
          pass_id?: string | null
          position?: Json | null
          session_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notes_parent_note_id_fkey"
            columns: ["parent_note_id"]
            isOneToOne: false
            referencedRelation: "notes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notes_pass_id_fkey"
            columns: ["pass_id"]
            isOneToOne: false
            referencedRelation: "pass_reviews"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notes_pass_id_fkey"
            columns: ["pass_id"]
            isOneToOne: false
            referencedRelation: "passes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notes_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "progress_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_preferences: {
        Row: {
          android_push_enabled: boolean
          category_clubs: boolean
          category_pet: boolean
          category_progress: boolean
          category_social: boolean
          category_system: boolean
          created_at: string
          updated_at: string
          user_id: string
          web_push_enabled: boolean
        }
        Insert: {
          android_push_enabled?: boolean
          category_clubs?: boolean
          category_pet?: boolean
          category_progress?: boolean
          category_social?: boolean
          category_system?: boolean
          created_at?: string
          updated_at?: string
          user_id: string
          web_push_enabled?: boolean
        }
        Update: {
          android_push_enabled?: boolean
          category_clubs?: boolean
          category_pet?: boolean
          category_progress?: boolean
          category_social?: boolean
          category_system?: boolean
          created_at?: string
          updated_at?: string
          user_id?: string
          web_push_enabled?: boolean
        }
        Relationships: []
      }
      notifications: {
        Row: {
          actor_id: string | null
          context: Json | null
          created_at: string
          dedupe_key: string | null
          id: string
          interaction_target_id: string | null
          read_at: string | null
          target_id: string | null
          target_type: string | null
          type: Database["public"]["Enums"]["notification_type"]
          user_id: string
        }
        Insert: {
          actor_id?: string | null
          context?: Json | null
          created_at?: string
          dedupe_key?: string | null
          id?: string
          interaction_target_id?: string | null
          read_at?: string | null
          target_id?: string | null
          target_type?: string | null
          type: Database["public"]["Enums"]["notification_type"]
          user_id: string
        }
        Update: {
          actor_id?: string | null
          context?: Json | null
          created_at?: string
          dedupe_key?: string | null
          id?: string
          interaction_target_id?: string | null
          read_at?: string | null
          target_id?: string | null
          target_type?: string | null
          type?: Database["public"]["Enums"]["notification_type"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_interaction_target_id_fkey"
            columns: ["interaction_target_id"]
            isOneToOne: false
            referencedRelation: "interaction_targets"
            referencedColumns: ["id"]
          },
        ]
      }
      passes: {
        Row: {
          created_at: string
          dropped_reason:
            | Database["public"]["Enums"]["pass_dropped_reason"]
            | null
          dropped_reason_note: string | null
          edition_id: string | null
          finished_on: string | null
          id: string
          is_active: boolean
          is_public: boolean
          item_id: string
          item_type: Database["public"]["Enums"]["item_type"]
          pinned_order: number | null
          planned_on: string | null
          position: Json
          rating: number | null
          review: string | null
          review_is_spoiler: boolean
          started_on: string | null
          status: Database["public"]["Enums"]["media_status"]
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          dropped_reason?:
            | Database["public"]["Enums"]["pass_dropped_reason"]
            | null
          dropped_reason_note?: string | null
          edition_id?: string | null
          finished_on?: string | null
          id?: string
          is_active?: boolean
          is_public?: boolean
          item_id: string
          item_type: Database["public"]["Enums"]["item_type"]
          pinned_order?: number | null
          planned_on?: string | null
          position?: Json
          rating?: number | null
          review?: string | null
          review_is_spoiler?: boolean
          started_on?: string | null
          status?: Database["public"]["Enums"]["media_status"]
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          dropped_reason?:
            | Database["public"]["Enums"]["pass_dropped_reason"]
            | null
          dropped_reason_note?: string | null
          edition_id?: string | null
          finished_on?: string | null
          id?: string
          is_active?: boolean
          is_public?: boolean
          item_id?: string
          item_type?: Database["public"]["Enums"]["item_type"]
          pinned_order?: number | null
          planned_on?: string | null
          position?: Json
          rating?: number | null
          review?: string | null
          review_is_spoiler?: boolean
          started_on?: string | null
          status?: Database["public"]["Enums"]["media_status"]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      pending_import_rows: {
        Row: {
          created_at: string
          id: string
          item_type: Database["public"]["Enums"]["item_type"]
          payload: Json
          resolved_at: string | null
          resolved_by: string | null
          status: Database["public"]["Enums"]["pending_import_status"]
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          item_type: Database["public"]["Enums"]["item_type"]
          payload: Json
          resolved_at?: string | null
          resolved_by?: string | null
          status?: Database["public"]["Enums"]["pending_import_status"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          item_type?: Database["public"]["Enums"]["item_type"]
          payload?: Json
          resolved_at?: string | null
          resolved_by?: string | null
          status?: Database["public"]["Enums"]["pending_import_status"]
          user_id?: string
        }
        Relationships: []
      }
      people: {
        Row: {
          aliases: string[]
          bio: string | null
          birth_date: string | null
          created_at: string
          credits_hydrated_at: string | null
          death_date: string | null
          id: string
          known_for: string | null
          name: string
          openlibrary_key: string | null
          photo_url: string | null
          place_of_birth: string | null
          tmdb_id: number | null
        }
        Insert: {
          aliases?: string[]
          bio?: string | null
          birth_date?: string | null
          created_at?: string
          credits_hydrated_at?: string | null
          death_date?: string | null
          id?: string
          known_for?: string | null
          name: string
          openlibrary_key?: string | null
          photo_url?: string | null
          place_of_birth?: string | null
          tmdb_id?: number | null
        }
        Update: {
          aliases?: string[]
          bio?: string | null
          birth_date?: string | null
          created_at?: string
          credits_hydrated_at?: string | null
          death_date?: string | null
          id?: string
          known_for?: string | null
          name?: string
          openlibrary_key?: string | null
          photo_url?: string | null
          place_of_birth?: string | null
          tmdb_id?: number | null
        }
        Relationships: []
      }
      pet_acorn_ledger: {
        Row: {
          amount: number
          created_at: string
          id: string
          source_key: string
          user_id: string
        }
        Insert: {
          amount: number
          created_at?: string
          id?: string
          source_key: string
          user_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          id?: string
          source_key?: string
          user_id?: string
        }
        Relationships: []
      }
      pet_battles: {
        Row: {
          adventure_day: string | null
          attempt: number | null
          content_hash: string
          created_at: string
          digest: string | null
          enemy_id: string
          id: string
          inputs: Json | null
          intent_id: string
          kind: string
          resolved_at: string | null
          result: Json | null
          reward: Json | null
          ruleset_version: string
          seed: string
          snapshot: Json
          status: string
          user_id: string
        }
        Insert: {
          adventure_day?: string | null
          attempt?: number | null
          content_hash: string
          created_at?: string
          digest?: string | null
          enemy_id: string
          id?: string
          inputs?: Json | null
          intent_id: string
          kind?: string
          resolved_at?: string | null
          result?: Json | null
          reward?: Json | null
          ruleset_version: string
          seed: string
          snapshot: Json
          status?: string
          user_id: string
        }
        Update: {
          adventure_day?: string | null
          attempt?: number | null
          content_hash?: string
          created_at?: string
          digest?: string | null
          enemy_id?: string
          id?: string
          inputs?: Json | null
          intent_id?: string
          kind?: string
          resolved_at?: string | null
          result?: Json | null
          reward?: Json | null
          ruleset_version?: string
          seed?: string
          snapshot?: Json
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      pet_cosmetics: {
        Row: {
          acquired_at: string
          cosmetic_id: string
          user_id: string
        }
        Insert: {
          acquired_at?: string
          cosmetic_id: string
          user_id: string
        }
        Update: {
          acquired_at?: string
          cosmetic_id?: string
          user_id?: string
        }
        Relationships: []
      }
      pet_loadout: {
        Row: {
          user_id: string
          weapon_battle_id: string | null
          amulet_battle_id: string | null
          updated_at: string
        }
        Insert: {
          user_id: string
          weapon_battle_id?: string | null
          amulet_battle_id?: string | null
          updated_at?: string
        }
        Update: {
          user_id?: string
          weapon_battle_id?: string | null
          amulet_battle_id?: string | null
          updated_at?: string
        }
        Relationships: [
          { foreignKeyName: "pet_loadout_weapon_battle_id_fkey"; columns: ["weapon_battle_id"]; isOneToOne: false; referencedRelation: "pet_battles"; referencedColumns: ["id"] },
          { foreignKeyName: "pet_loadout_amulet_battle_id_fkey"; columns: ["amulet_battle_id"]; isOneToOne: false; referencedRelation: "pet_battles"; referencedColumns: ["id"] },
        ]
      }
      pet_daily_missions: {
        Row: {
          completed_at: string | null
          created_at: string
          day: string
          id: string
          item_id: string | null
          item_title: string | null
          item_type: string | null
          slot: number
          target: number
          template: string
          user_id: string
          xp: number
        }
        Insert: {
          completed_at?: string | null
          created_at?: string
          day: string
          id?: string
          item_id?: string | null
          item_title?: string | null
          item_type?: string | null
          slot: number
          target: number
          template: string
          user_id: string
          xp: number
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          day?: string
          id?: string
          item_id?: string | null
          item_title?: string | null
          item_type?: string | null
          slot?: number
          target?: number
          template?: string
          user_id?: string
          xp?: number
        }
        Relationships: []
      }
      pet_nudges: {
        Row: {
          created_at: string
          day: string
          id: string
          kind: string
          streak: number | null
          user_id: string
        }
        Insert: {
          created_at?: string
          day: string
          id?: string
          kind: string
          streak?: number | null
          user_id: string
        }
        Update: {
          created_at?: string
          day?: string
          id?: string
          kind?: string
          streak?: number | null
          user_id?: string
        }
        Relationships: []
      }
      pet_state: {
        Row: {
          camp_scene: string | null
          class: string
          companion_hidden: boolean
          created_at: string
          hatched_at: string
          last_level: number
          last_stage: string
          name: string
          updated_at: string
          user_id: string
        }
        Insert: {
          camp_scene?: string | null
          class: string
          companion_hidden?: boolean
          created_at?: string
          hatched_at?: string
          last_level?: number
          last_stage?: string
          name: string
          updated_at?: string
          user_id: string
        }
        Update: {
          camp_scene?: string | null
          class?: string
          companion_hidden?: boolean
          created_at?: string
          hatched_at?: string
          last_level?: number
          last_stage?: string
          name?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      places: {
        Row: {
          category: string
          city: string | null
          country: string | null
          country_code: string | null
          created_at: string
          id: string
          lat: number
          layer: string
          lng: number
          name: string
          provider: string
          provider_ref: string
          region: string | null
          updated_at: string
          wikidata_qid: string | null
        }
        Insert: {
          category: string
          city?: string | null
          country?: string | null
          country_code?: string | null
          created_at?: string
          id?: string
          lat: number
          layer: string
          lng: number
          name: string
          provider: string
          provider_ref: string
          region?: string | null
          updated_at?: string
          wikidata_qid?: string | null
        }
        Update: {
          category?: string
          city?: string | null
          country?: string | null
          country_code?: string | null
          created_at?: string
          id?: string
          lat?: number
          layer?: string
          lng?: number
          name?: string
          provider?: string
          provider_ref?: string
          region?: string | null
          updated_at?: string
          wikidata_qid?: string | null
        }
        Relationships: []
      }
      play_games: {
        Row: {
          created_at: string
          events: Json
          finished_at: string
          id: string
          owner_id: string
          saved_at: string
          started_at: string
          summary: Json
          tool_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          events: Json
          finished_at: string
          id: string
          owner_id: string
          saved_at: string
          started_at: string
          summary: Json
          tool_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          events?: Json
          finished_at?: string
          id?: string
          owner_id?: string
          saved_at?: string
          started_at?: string
          summary?: Json
          tool_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      play_players: {
        Row: {
          created_at: string
          id: string
          linked_user_id: string | null
          name: string
          owner_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id: string
          linked_user_id?: string | null
          name: string
          owner_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          linked_user_id?: string | null
          name?: string
          owner_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      post_preferences: {
        Row: {
          autopost_dropped: boolean
          autopost_finished: boolean
          autopost_started: boolean
          autopost_watched: boolean
          updated_at: string
          user_id: string
        }
        Insert: {
          autopost_dropped?: boolean
          autopost_finished?: boolean
          autopost_started?: boolean
          autopost_watched?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          autopost_dropped?: boolean
          autopost_finished?: boolean
          autopost_started?: boolean
          autopost_watched?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      posts: {
        Row: {
          anchor_id: string
          anchor_type: Database["public"]["Enums"]["post_anchor_type"]
          author_id: string
          body: string | null
          created_at: string
          id: string
          is_spoiler: boolean
          kind: Database["public"]["Enums"]["post_kind"]
          source_id: string | null
          source_kind: Database["public"]["Enums"]["post_source_kind"] | null
          updated_at: string
        }
        Insert: {
          anchor_id: string
          anchor_type: Database["public"]["Enums"]["post_anchor_type"]
          author_id: string
          body?: string | null
          created_at?: string
          id?: string
          is_spoiler?: boolean
          kind: Database["public"]["Enums"]["post_kind"]
          source_id?: string | null
          source_kind?: Database["public"]["Enums"]["post_source_kind"] | null
          updated_at?: string
        }
        Update: {
          anchor_id?: string
          anchor_type?: Database["public"]["Enums"]["post_anchor_type"]
          author_id?: string
          body?: string | null
          created_at?: string
          id?: string
          is_spoiler?: boolean
          kind?: Database["public"]["Enums"]["post_kind"]
          source_id?: string | null
          source_kind?: Database["public"]["Enums"]["post_source_kind"] | null
          updated_at?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_url: string | null
          bio: string | null
          created_at: string
          daily_goal_minutes: number | null
          display_name: string | null
          hide_dropped: boolean
          interests: Database["public"]["Enums"]["item_type"][] | null
          is_public: boolean
          onboarded_at: string | null
          role: Database["public"]["Enums"]["user_role"]
          show_optional_readings: boolean
          updated_at: string
          user_id: string
          username: string
        }
        Insert: {
          avatar_url?: string | null
          bio?: string | null
          created_at?: string
          daily_goal_minutes?: number | null
          display_name?: string | null
          hide_dropped?: boolean
          interests?: Database["public"]["Enums"]["item_type"][] | null
          is_public?: boolean
          onboarded_at?: string | null
          role?: Database["public"]["Enums"]["user_role"]
          show_optional_readings?: boolean
          updated_at?: string
          user_id: string
          username: string
        }
        Update: {
          avatar_url?: string | null
          bio?: string | null
          created_at?: string
          daily_goal_minutes?: number | null
          display_name?: string | null
          hide_dropped?: boolean
          interests?: Database["public"]["Enums"]["item_type"][] | null
          is_public?: boolean
          onboarded_at?: string | null
          role?: Database["public"]["Enums"]["user_role"]
          show_optional_readings?: boolean
          updated_at?: string
          user_id?: string
          username?: string
        }
        Relationships: []
      }
      progress_sessions: {
        Row: {
          created_at: string
          duration_minutes: number | null
          id: string
          note: string | null
          pass_id: string
          position: Json
          session_date: string
          started_at: string | null
          user_id: string
        }
        Insert: {
          created_at?: string
          duration_minutes?: number | null
          id?: string
          note?: string | null
          pass_id: string
          position?: Json
          session_date?: string
          started_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          duration_minutes?: number | null
          id?: string
          note?: string | null
          pass_id?: string
          position?: Json
          session_date?: string
          started_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "progress_sessions_pass_id_fkey"
            columns: ["pass_id"]
            isOneToOne: false
            referencedRelation: "pass_reviews"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "progress_sessions_pass_id_fkey"
            columns: ["pass_id"]
            isOneToOne: false
            referencedRelation: "passes"
            referencedColumns: ["id"]
          },
        ]
      }
      push_devices: {
        Row: {
          app_version: string | null
          auth: string | null
          created_at: string
          device_id: string | null
          device_name: string | null
          enabled: boolean
          endpoint: string | null
          failure_count: number
          id: string
          last_error: string | null
          last_error_at: string | null
          last_success_at: string | null
          p256dh: string | null
          platform: Database["public"]["Enums"]["push_platform"]
          token: string | null
          user_id: string
        }
        Insert: {
          app_version?: string | null
          auth?: string | null
          created_at?: string
          device_id?: string | null
          device_name?: string | null
          enabled?: boolean
          endpoint?: string | null
          failure_count?: number
          id?: string
          last_error?: string | null
          last_error_at?: string | null
          last_success_at?: string | null
          p256dh?: string | null
          platform: Database["public"]["Enums"]["push_platform"]
          token?: string | null
          user_id: string
        }
        Update: {
          app_version?: string | null
          auth?: string | null
          created_at?: string
          device_id?: string | null
          device_name?: string | null
          enabled?: boolean
          endpoint?: string | null
          failure_count?: number
          id?: string
          last_error?: string | null
          last_error_at?: string | null
          last_success_at?: string | null
          p256dh?: string | null
          platform?: Database["public"]["Enums"]["push_platform"]
          token?: string | null
          user_id?: string
        }
        Relationships: []
      }
      push_subscriptions: {
        Row: {
          channel: Database["public"]["Enums"]["push_channel"]
          created_at: string
          credentials: Json
          id: string
          user_id: string
        }
        Insert: {
          channel?: Database["public"]["Enums"]["push_channel"]
          created_at?: string
          credentials: Json
          id?: string
          user_id: string
        }
        Update: {
          channel?: Database["public"]["Enums"]["push_channel"]
          created_at?: string
          credentials?: Json
          id?: string
          user_id?: string
        }
        Relationships: []
      }
      reactions: {
        Row: {
          created_at: string
          id: string
          interaction_target_id: string
          kind: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          interaction_target_id: string
          kind: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          interaction_target_id?: string
          kind?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reactions_interaction_target_id_fkey"
            columns: ["interaction_target_id"]
            isOneToOne: false
            referencedRelation: "interaction_targets"
            referencedColumns: ["id"]
          },
        ]
      }
      saga_follows: {
        Row: {
          created_at: string
          saga_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          saga_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          saga_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "saga_follows_saga_id_fkey"
            columns: ["saga_id"]
            isOneToOne: false
            referencedRelation: "sagas"
            referencedColumns: ["id"]
          },
        ]
      }
      saga_items: {
        Row: {
          created_at: string
          id: string
          is_primary: boolean
          item_id: string
          item_type: Database["public"]["Enums"]["item_type"]
          optional: boolean
          placement: Database["public"]["Enums"]["saga_placement"] | null
          position: number | null
          role: Database["public"]["Enums"]["saga_item_role"] | null
          saga_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_primary?: boolean
          item_id: string
          item_type: Database["public"]["Enums"]["item_type"]
          optional?: boolean
          placement?: Database["public"]["Enums"]["saga_placement"] | null
          position?: number | null
          role?: Database["public"]["Enums"]["saga_item_role"] | null
          saga_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_primary?: boolean
          item_id?: string
          item_type?: Database["public"]["Enums"]["item_type"]
          optional?: boolean
          placement?: Database["public"]["Enums"]["saga_placement"] | null
          position?: number | null
          role?: Database["public"]["Enums"]["saga_item_role"] | null
          saga_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "saga_items_saga_id_fkey"
            columns: ["saga_id"]
            isOneToOne: false
            referencedRelation: "sagas"
            referencedColumns: ["id"]
          },
        ]
      }
      saga_optional_skips: {
        Row: {
          created_at: string
          item_id: string
          item_type: Database["public"]["Enums"]["item_type"]
          saga_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          item_id: string
          item_type: Database["public"]["Enums"]["item_type"]
          saga_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          item_id?: string
          item_type?: Database["public"]["Enums"]["item_type"]
          saga_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "saga_optional_skips_saga_id_fkey"
            columns: ["saga_id"]
            isOneToOne: false
            referencedRelation: "sagas"
            referencedColumns: ["id"]
          },
        ]
      }
      saga_placement_windows: {
        Row: {
          after_child_saga_id: string | null
          after_item_id: string | null
          after_item_type: Database["public"]["Enums"]["item_type"] | null
          before_child_saga_id: string | null
          before_item_id: string | null
          before_item_type: Database["public"]["Enums"]["item_type"] | null
          child_saga_id: string | null
          created_at: string
          id: string
          item_id: string | null
          item_type: Database["public"]["Enums"]["item_type"] | null
          motivo: Database["public"]["Enums"]["saga_window_reason"] | null
          saga_id: string
        }
        Insert: {
          after_child_saga_id?: string | null
          after_item_id?: string | null
          after_item_type?: Database["public"]["Enums"]["item_type"] | null
          before_child_saga_id?: string | null
          before_item_id?: string | null
          before_item_type?: Database["public"]["Enums"]["item_type"] | null
          child_saga_id?: string | null
          created_at?: string
          id?: string
          item_id?: string | null
          item_type?: Database["public"]["Enums"]["item_type"] | null
          motivo?: Database["public"]["Enums"]["saga_window_reason"] | null
          saga_id: string
        }
        Update: {
          after_child_saga_id?: string | null
          after_item_id?: string | null
          after_item_type?: Database["public"]["Enums"]["item_type"] | null
          before_child_saga_id?: string | null
          before_item_id?: string | null
          before_item_type?: Database["public"]["Enums"]["item_type"] | null
          child_saga_id?: string | null
          created_at?: string
          id?: string
          item_id?: string | null
          item_type?: Database["public"]["Enums"]["item_type"] | null
          motivo?: Database["public"]["Enums"]["saga_window_reason"] | null
          saga_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "saga_placement_windows_after_child_saga_id_fkey"
            columns: ["after_child_saga_id"]
            isOneToOne: false
            referencedRelation: "sagas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "saga_placement_windows_before_child_saga_id_fkey"
            columns: ["before_child_saga_id"]
            isOneToOne: false
            referencedRelation: "sagas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "saga_placement_windows_child_saga_id_fkey"
            columns: ["child_saga_id"]
            isOneToOne: false
            referencedRelation: "sagas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "saga_placement_windows_saga_id_fkey"
            columns: ["saga_id"]
            isOneToOne: false
            referencedRelation: "sagas"
            referencedColumns: ["id"]
          },
        ]
      }
      saga_route_choices: {
        Row: {
          created_at: string
          route_slug: string
          saga_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          route_slug: string
          saga_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          route_slug?: string
          saga_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "saga_route_choices_saga_id_fkey"
            columns: ["saga_id"]
            isOneToOne: false
            referencedRelation: "sagas"
            referencedColumns: ["id"]
          },
        ]
      }
      saga_route_entries: {
        Row: {
          child_saga_id: string | null
          created_at: string
          id: string
          item_id: string | null
          item_type: Database["public"]["Enums"]["item_type"] | null
          note: string | null
          position: number
          route_id: string
        }
        Insert: {
          child_saga_id?: string | null
          created_at?: string
          id?: string
          item_id?: string | null
          item_type?: Database["public"]["Enums"]["item_type"] | null
          note?: string | null
          position: number
          route_id: string
        }
        Update: {
          child_saga_id?: string | null
          created_at?: string
          id?: string
          item_id?: string | null
          item_type?: Database["public"]["Enums"]["item_type"] | null
          note?: string | null
          position?: number
          route_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "saga_route_entries_child_saga_id_fkey"
            columns: ["child_saga_id"]
            isOneToOne: false
            referencedRelation: "sagas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "saga_route_entries_route_id_fkey"
            columns: ["route_id"]
            isOneToOne: false
            referencedRelation: "saga_routes"
            referencedColumns: ["id"]
          },
        ]
      }
      saga_routes: {
        Row: {
          created_at: string
          id: string
          is_reading_order: boolean
          name: string
          position: number
          saga_id: string
          slug: string
          summary: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          is_reading_order?: boolean
          name: string
          position?: number
          saga_id: string
          slug: string
          summary?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          is_reading_order?: boolean
          name?: string
          position?: number
          saga_id?: string
          slug?: string
          summary?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "saga_routes_saga_id_fkey"
            columns: ["saga_id"]
            isOneToOne: false
            referencedRelation: "sagas"
            referencedColumns: ["id"]
          },
        ]
      }
      saga_tandems: {
        Row: {
          created_at: string
          modo: Database["public"]["Enums"]["saga_tandem_mode"] | null
          nota: string | null
          position: number
          saga_id: string
        }
        Insert: {
          created_at?: string
          modo?: Database["public"]["Enums"]["saga_tandem_mode"] | null
          nota?: string | null
          position: number
          saga_id: string
        }
        Update: {
          created_at?: string
          modo?: Database["public"]["Enums"]["saga_tandem_mode"] | null
          nota?: string | null
          position?: number
          saga_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "saga_tandems_saga_id_fkey"
            columns: ["saga_id"]
            isOneToOne: false
            referencedRelation: "sagas"
            referencedColumns: ["id"]
          },
        ]
      }
      sagas: {
        Row: {
          accent_color: string | null
          cover_url: string | null
          created_at: string
          id: string
          name: string
          optional_in_parent: boolean
          overview: string | null
          parent_saga_id: string | null
          placement_in_parent:
            | Database["public"]["Enums"]["saga_placement"]
            | null
          position_in_parent: number | null
          show_map: boolean
          source: string
          tmdb_collection_id: number | null
        }
        Insert: {
          accent_color?: string | null
          cover_url?: string | null
          created_at?: string
          id?: string
          name: string
          optional_in_parent?: boolean
          overview?: string | null
          parent_saga_id?: string | null
          placement_in_parent?:
            | Database["public"]["Enums"]["saga_placement"]
            | null
          position_in_parent?: number | null
          show_map?: boolean
          source?: string
          tmdb_collection_id?: number | null
        }
        Update: {
          accent_color?: string | null
          cover_url?: string | null
          created_at?: string
          id?: string
          name?: string
          optional_in_parent?: boolean
          overview?: string | null
          parent_saga_id?: string | null
          placement_in_parent?:
            | Database["public"]["Enums"]["saga_placement"]
            | null
          position_in_parent?: number | null
          show_map?: boolean
          source?: string
          tmdb_collection_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "sagas_parent_saga_id_fkey"
            columns: ["parent_saga_id"]
            isOneToOne: false
            referencedRelation: "sagas"
            referencedColumns: ["id"]
          },
        ]
      }
      series: {
        Row: {
          backdrop_url: string | null
          cover_url: string | null
          created_at: string
          creator: string | null
          episode_runtime_minutes: number | null
          episodes_synced_at: string | null
          genres: string[] | null
          hydrated_at: string | null
          id: string
          next_episode_air_date: string | null
          original_title: string | null
          release_year: number | null
          synopsis: string | null
          title: string | null
          tmdb_id: number | null
          tmdb_status: string | null
          total_episodes: number | null
          total_seasons: number | null
        }
        Insert: {
          backdrop_url?: string | null
          cover_url?: string | null
          created_at?: string
          creator?: string | null
          episode_runtime_minutes?: number | null
          episodes_synced_at?: string | null
          genres?: string[] | null
          hydrated_at?: string | null
          id?: string
          next_episode_air_date?: string | null
          original_title?: string | null
          release_year?: number | null
          synopsis?: string | null
          title?: string | null
          tmdb_id?: number | null
          tmdb_status?: string | null
          total_episodes?: number | null
          total_seasons?: number | null
        }
        Update: {
          backdrop_url?: string | null
          cover_url?: string | null
          created_at?: string
          creator?: string | null
          episode_runtime_minutes?: number | null
          episodes_synced_at?: string | null
          genres?: string[] | null
          hydrated_at?: string | null
          id?: string
          next_episode_air_date?: string | null
          original_title?: string | null
          release_year?: number | null
          synopsis?: string | null
          title?: string | null
          tmdb_id?: number | null
          tmdb_status?: string | null
          total_episodes?: number | null
          total_seasons?: number | null
        }
        Relationships: []
      }
      series_episodes: {
        Row: {
          air_date: string | null
          created_at: string
          episode_number: number
          id: string
          runtime_minutes: number | null
          season_number: number
          series_id: string
          still_url: string | null
          synopsis: string | null
          title: string | null
        }
        Insert: {
          air_date?: string | null
          created_at?: string
          episode_number: number
          id?: string
          runtime_minutes?: number | null
          season_number: number
          series_id: string
          still_url?: string | null
          synopsis?: string | null
          title?: string | null
        }
        Update: {
          air_date?: string | null
          created_at?: string
          episode_number?: number
          id?: string
          runtime_minutes?: number | null
          season_number?: number
          series_id?: string
          still_url?: string | null
          synopsis?: string | null
          title?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "series_episodes_series_id_fkey"
            columns: ["series_id"]
            isOneToOne: false
            referencedRelation: "series"
            referencedColumns: ["id"]
          },
        ]
      }
      user_blocks: {
        Row: {
          blocked_id: string
          blocker_id: string
          created_at: string
        }
        Insert: {
          blocked_id: string
          blocker_id: string
          created_at?: string
        }
        Update: {
          blocked_id?: string
          blocker_id?: string
          created_at?: string
        }
        Relationships: []
      }
      user_celebrations: {
        Row: {
          claim_expires_at: string | null
          claim_token: string | null
          created_at: string
          displayed_at: string | null
          event_key: string
          event_type: string
          first_triggered_at: string
          id: string
          last_triggered_at: string
          payload: Json
          user_id: string
        }
        Insert: {
          claim_expires_at?: string | null
          claim_token?: string | null
          created_at?: string
          displayed_at?: string | null
          event_key: string
          event_type: string
          first_triggered_at?: string
          id?: string
          last_triggered_at?: string
          payload?: Json
          user_id: string
        }
        Update: {
          claim_expires_at?: string | null
          claim_token?: string | null
          created_at?: string
          displayed_at?: string | null
          event_key?: string
          event_type?: string
          first_triggered_at?: string
          id?: string
          last_triggered_at?: string
          payload?: Json
          user_id?: string
        }
        Relationships: []
      }
          experience_favorites: {
        Row: {
          experience_id: string
          moment_id: string
          user_id: string
        }
        Insert: {
          experience_id: string
          moment_id: string
          user_id: string
        }
        Update: {
          experience_id?: string
          moment_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "experience_favorites_experience_id_fkey"
            columns: ["experience_id"]
            isOneToOne: false
            referencedRelation: "experiences"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "experience_favorites_experience_id_user_id_fkey"
            columns: ["experience_id", "user_id"]
            isOneToOne: true
            referencedRelation: "experience_participants"
            referencedColumns: ["experience_id", "user_id"]
          },
          {
            foreignKeyName: "experience_favorites_moment_id_experience_id_fkey"
            columns: ["moment_id", "experience_id"]
            isOneToOne: false
            referencedRelation: "experience_moments"
            referencedColumns: ["id", "experience_id"]
          },
        ]
      }
      experience_moment_participants: {
        Row: {
          attendance_state: string
          experience_id: string
          moment_id: string
          participant_id: string
        }
        Insert: {
          attendance_state?: string
          experience_id: string
          moment_id: string
          participant_id: string
        }
        Update: {
          attendance_state?: string
          experience_id?: string
          moment_id?: string
          participant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "experience_moment_participant_participant_id_experience_id_fkey"
            columns: ["participant_id", "experience_id"]
            isOneToOne: false
            referencedRelation: "experience_participants"
            referencedColumns: ["id", "experience_id"]
          },
          {
            foreignKeyName: "experience_moment_participants_experience_id_fkey"
            columns: ["experience_id"]
            isOneToOne: false
            referencedRelation: "experiences"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "experience_moment_participants_moment_id_experience_id_fkey"
            columns: ["moment_id", "experience_id"]
            isOneToOne: false
            referencedRelation: "experience_moments"
            referencedColumns: ["id", "experience_id"]
          },
        ]
      }
      experience_moment_reviews: {
        Row: {
          author_id: string
          body: string | null
          created_at: string
          experience_id: string
          id: string
          moment_id: string
          participant_id: string
          rating: number | null
          share_with_profile: boolean
          updated_at: string
        }
        Insert: {
          author_id: string
          body?: string | null
          created_at?: string
          experience_id: string
          id?: string
          moment_id: string
          participant_id: string
          rating?: number | null
          share_with_profile?: boolean
          updated_at?: string
        }
        Update: {
          author_id?: string
          body?: string | null
          created_at?: string
          experience_id?: string
          id?: string
          moment_id?: string
          participant_id?: string
          rating?: number | null
          share_with_profile?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "experience_moment_reviews_experience_id_fkey"
            columns: ["experience_id"]
            isOneToOne: false
            referencedRelation: "experiences"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "experience_moment_reviews_moment_id_experience_id_fkey"
            columns: ["moment_id", "experience_id"]
            isOneToOne: false
            referencedRelation: "experience_moments"
            referencedColumns: ["id", "experience_id"]
          },
          {
            foreignKeyName: "experience_moment_reviews_moment_id_participant_id_fkey"
            columns: ["moment_id", "participant_id"]
            isOneToOne: true
            referencedRelation: "experience_moment_participants"
            referencedColumns: ["moment_id", "participant_id"]
          },
          {
            foreignKeyName: "experience_moment_reviews_participant_id_experience_id_fkey"
            columns: ["participant_id", "experience_id"]
            isOneToOne: false
            referencedRelation: "experience_participants"
            referencedColumns: ["id", "experience_id"]
          },
        ]
      }
      experience_moments: {
        Row: {
          created_at: string
          ends_on: string | null
          experience_id: string
          id: string
          kind: string
          place_id: string | null
          place_label: string | null
          position: number
          starts_on: string | null
          title: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          ends_on?: string | null
          experience_id: string
          id?: string
          kind: string
          place_id?: string | null
          place_label?: string | null
          position: number
          starts_on?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          ends_on?: string | null
          experience_id?: string
          id?: string
          kind?: string
          place_id?: string | null
          place_label?: string | null
          position?: number
          starts_on?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "experience_moments_experience_id_fkey"
            columns: ["experience_id"]
            isOneToOne: false
            referencedRelation: "experiences"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "experience_moments_place_id_fkey"
            columns: ["place_id"]
            isOneToOne: false
            referencedRelation: "places"
            referencedColumns: ["id"]
          },
        ]
      }
      experience_participants: {
        Row: {
          created_at: string
          experience_id: string
          guest_name: string | null
          id: string
          invitation_state: string
          share_identity: boolean
          updated_at: string
          user_id: string | null
        }
        Insert: {
          created_at?: string
          experience_id: string
          guest_name?: string | null
          id?: string
          invitation_state?: string
          share_identity?: boolean
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          experience_id?: string
          guest_name?: string | null
          id?: string
          invitation_state?: string
          share_identity?: boolean
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "experience_participants_experience_id_fkey"
            columns: ["experience_id"]
            isOneToOne: false
            referencedRelation: "experiences"
            referencedColumns: ["id"]
          },
        ]
      }
      experience_photos: {
        Row: {
          author_id: string
          created_at: string
          experience_id: string
          id: string
          mime_type: string
          moment_id: string | null
          share_with_profile: boolean
          status: string
          storage_path: string
        }
        Insert: {
          author_id: string
          created_at?: string
          experience_id: string
          id?: string
          mime_type: string
          moment_id?: string | null
          share_with_profile?: boolean
          status?: string
          storage_path: string
        }
        Update: {
          author_id?: string
          created_at?: string
          experience_id?: string
          id?: string
          mime_type?: string
          moment_id?: string | null
          share_with_profile?: boolean
          status?: string
          storage_path?: string
        }
        Relationships: [
          {
            foreignKeyName: "experience_photos_experience_id_fkey"
            columns: ["experience_id"]
            isOneToOne: false
            referencedRelation: "experiences"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "experience_photos_moment_id_experience_id_fkey"
            columns: ["moment_id", "experience_id"]
            isOneToOne: false
            referencedRelation: "experience_moments"
            referencedColumns: ["id", "experience_id"]
          },
        ]
      }
      experiences: {
        Row: {
          audience: string
          cover_photo_id: string | null
          created_at: string
          creator_id: string
          ends_on: string | null
          id: string
          revision: number
          shape: string
          starts_on: string | null
          state: string
          title: string
          updated_at: string
        }
        Insert: {
          audience?: string
          cover_photo_id?: string | null
          created_at?: string
          creator_id: string
          ends_on?: string | null
          id?: string
          revision?: number
          shape?: string
          starts_on?: string | null
          state?: string
          title: string
          updated_at?: string
        }
        Update: {
          audience?: string
          cover_photo_id?: string | null
          created_at?: string
          creator_id?: string
          ends_on?: string | null
          id?: string
          revision?: number
          shape?: string
          starts_on?: string | null
          state?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "experiences_cover_same_root"
            columns: ["cover_photo_id", "id"]
            isOneToOne: false
            referencedRelation: "experience_photos"
            referencedColumns: ["id", "experience_id"]
          },
        ]
      }
      wrap_up_shares: {
        Row: {
          created_at: string
          id: string
          kind: Database["public"]["Enums"]["wrap_up_kind"]
          period_end: string
          period_start: string
          summary: Json
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          kind: Database["public"]["Enums"]["wrap_up_kind"]
          period_end: string
          period_start: string
          summary: Json
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: Database["public"]["Enums"]["wrap_up_kind"]
          period_end?: string
          period_start?: string
          summary?: Json
          user_id?: string
        }
        Relationships: []
      }
      wrap_ups: {
        Row: {
          generated_at: string
          intensity: string
          kind: Database["public"]["Enums"]["wrap_up_kind"]
          payload: Json
          period_end: string
          period_start: string
          published_post_id: string | null
          refreshed_at: string | null
          seen_at: string | null
          user_id: string
        }
        Insert: {
          generated_at?: string
          intensity: string
          kind: Database["public"]["Enums"]["wrap_up_kind"]
          payload: Json
          period_end: string
          period_start: string
          published_post_id?: string | null
          refreshed_at?: string | null
          seen_at?: string | null
          user_id: string
        }
        Update: {
          generated_at?: string
          intensity?: string
          kind?: Database["public"]["Enums"]["wrap_up_kind"]
          payload?: Json
          period_end?: string
          period_start?: string
          published_post_id?: string | null
          refreshed_at?: string | null
          seen_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "wrap_ups_published_post_id_fkey"
            columns: ["published_post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
        ]
      }
}
    Views: {
      club_identities: {
        Row: {
          cover_url: string | null
          description: string | null
          id: string | null
          name: string | null
          slug: string | null
          visibility: Database["public"]["Enums"]["club_visibility"] | null
        }
        Insert: {
          cover_url?: string | null
          description?: string | null
          id?: string | null
          name?: string | null
          slug?: string | null
          visibility?: Database["public"]["Enums"]["club_visibility"] | null
        }
        Update: {
          cover_url?: string | null
          description?: string | null
          id?: string | null
          name?: string | null
          slug?: string | null
          visibility?: Database["public"]["Enums"]["club_visibility"] | null
        }
        Relationships: []
      }
      club_stats: {
        Row: {
          club_id: string | null
          member_count: number | null
        }
        Insert: {
          club_id?: string | null
          member_count?: never
        }
        Update: {
          club_id?: string | null
          member_count?: never
        }
        Relationships: []
      }
      pass_reviews: {
        Row: {
          created_at: string | null
          dropped_reason:
            | Database["public"]["Enums"]["pass_dropped_reason"]
            | null
          dropped_reason_note: string | null
          edition_id: string | null
          finished_on: string | null
          id: string | null
          is_active: boolean | null
          is_public: boolean | null
          item_id: string | null
          item_type: Database["public"]["Enums"]["item_type"] | null
          pinned_order: number | null
          position: Json | null
          rating: number | null
          review: string | null
          review_is_spoiler: boolean | null
          started_on: string | null
          status: Database["public"]["Enums"]["media_status"] | null
          updated_at: string | null
          user_id: string | null
        }
        Insert: {
          created_at?: string | null
          dropped_reason?: never
          dropped_reason_note?: never
          edition_id?: string | null
          finished_on?: string | null
          id?: string | null
          is_active?: boolean | null
          is_public?: boolean | null
          item_id?: string | null
          item_type?: Database["public"]["Enums"]["item_type"] | null
          pinned_order?: number | null
          position?: Json | null
          rating?: number | null
          review?: string | null
          review_is_spoiler?: boolean | null
          started_on?: string | null
          status?: Database["public"]["Enums"]["media_status"] | null
          updated_at?: string | null
          user_id?: string | null
        }
        Update: {
          created_at?: string | null
          dropped_reason?: never
          dropped_reason_note?: never
          edition_id?: string | null
          finished_on?: string | null
          id?: string | null
          is_active?: boolean | null
          is_public?: boolean | null
          item_id?: string | null
          item_type?: Database["public"]["Enums"]["item_type"] | null
          pinned_order?: number | null
          position?: Json | null
          rating?: number | null
          review?: string | null
          review_is_spoiler?: boolean | null
          started_on?: string | null
          status?: Database["public"]["Enums"]["media_status"] | null
          updated_at?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      profile_identities: {
        Row: {
          avatar_url: string | null
          bio: string | null
          created_at: string | null
          display_name: string | null
          is_public: boolean | null
          user_id: string | null
          username: string | null
        }
        Insert: {
          avatar_url?: string | null
          bio?: string | null
          created_at?: string | null
          display_name?: string | null
          is_public?: boolean | null
          user_id?: string | null
          username?: string | null
        }
        Update: {
          avatar_url?: string | null
          bio?: string | null
          created_at?: string | null
          display_name?: string | null
          is_public?: boolean | null
          user_id?: string | null
          username?: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      erasure_preflight: { Args: { p_account: string }; Returns: Json }
      pending_erasures: { Args: never; Returns: { account_id: string; requested_at: string }[] }
      community_rating_counts: {
        Args: { p_kind: Database["public"]["Enums"]["item_type"]; p_item: string }
        Returns: { score: number; votes: number }[]
      }
      my_privacy_status: { Args: never; Returns: string }
      check_beta_signup: { Args: { p_email: string; p_code: string; p_username: string }; Returns: string }
      manage_beta_invitation: { Args: { p_email: string; p_revoke: boolean }; Returns: string }
      request_my_erasure: { Args: never; Returns: undefined }
      export_my_data: { Args: never; Returns: Json }
      save_comparison_group: {
        // SQL intentionally accepts NULL id/revision for creation; generator omits argument nullability.
        Args: { p_id: string | null; p_name: string; p_user_ids: string[]; p_expected_revision: number | null }
        Returns: Database["public"]["Tables"]["comparison_groups"]["Row"]
        SetofOptions: { from: "*"; to: "comparison_groups"; isOneToOne: true; isSetofReturn: false }
      }
      delete_comparison_group: {
        Args: { p_id: string; p_expected_revision: number }
        Returns: boolean
      }
      release_set_subscription: {
        Args: { p_release_id: string; p_active: boolean }
        Returns: ReleaseSubscriptionRow[]
        SetofOptions: { from: "*"; to: "release_subscriptions"; isOneToOne: false; isSetofReturn: true }
      }
      release_editorial_save: {
        Args: { p_input: Json; p_release_id?: string; p_expected_revision?: number; p_expected_updated_at?: string }
        Returns: ReleaseDatabaseRow[]
        SetofOptions: { from: "*"; to: "cultural_releases"; isOneToOne: false; isSetofReturn: true }
      }
      release_upsert_tmdb: {
        Args: { p_rows: Json; p_expected_attempt: string }
        Returns: ReleaseDatabaseRow[]
        SetofOptions: { from: "*"; to: "cultural_releases"; isOneToOne: false; isSetofReturn: true }
      }
      claim_release_deliveries: {
        Args: { p_limit?: number; p_now?: string }
        Returns: (Omit<ReleaseDeliveryClaim, "release_payload"> & { release_payload: Json })[]
      }
      accept_release_delivery: {
        Args: { p_delivery_id: string; p_claim_token: string }
        Returns: { id: string; user_id: string }[]
      }
      retry_release_delivery: {
        Args: { p_delivery_id: string; p_claim_token: string; p_error?: string }
        Returns: boolean
      }
      release_delivery_is_current: {
        Args: { p_delivery_id: string; p_claim_token: string }
        Returns: boolean
      }
      experience_delete: {
        Args: { p_id: string; p_confirmation: string }
        Returns: Json
      }
      admin_moderation_list: {
        Args: {
          p_kind: string
          p_offset: number
          p_query: string
          p_status: string
        }
        Returns: Json
      }
      admin_moderate_content: {
        Args: {
          p_action: string
          p_confirmation: string
          p_id: string
          p_kind: string
          p_reason: string
        }
        Returns: Json
      }
      admin_review_report: {
        Args: { p_id: string; p_reason: string; p_status: string }
        Returns: Json
      }
      admin_moderation_audio: { Args: { p_comment_id: string }; Returns: Json }
      claim_pet_acorns: {
        Args: { p_epoch: string; p_rates: Json; p_user: string }
        Returns: {
          amount: number
          created_at: string
          id: string
          source_key: string
          user_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "pet_acorn_ledger"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      buy_pet_cosmetic: {
        Args: { p_cosmetic: string; p_price: number; p_user: string }
        Returns: Json
      }
      moderation_audio_is_evidence: {
        Args: { p_path: string }
        Returns: boolean
      }
      archive_register_movie: {
        Args: { p_data: Json; p_job: string; p_ordinal: number; p_tmdb: number }
        Returns: string
      }
      archive_error: {
        Args: { p_code: string; p_job: string; p_ordinal: number }
        Returns: undefined
      }
      archive_review_row: {
        Args: { p_job: string; p_ordinal: number }
        Returns: Json
      }
      archive_review_job: { Args: { p_job: string }; Returns: Json }
      archive_summary: { Args: { p_job: string }; Returns: Json }
      archive_decide: {
        Args: {
          p_decision: string
          p_job: string
          p_ordinal: number
          p_version: string
        }
        Returns: Json
      }
      archive_apply: {
        Args: { p_job: string; p_movie: string; p_ordinal: number }
        Returns: string
      }
      archive_confirm: {
        Args: { p_announce: boolean; p_job: string; p_public: boolean }
        Returns: undefined
      }
      archive_create: { Args: { p_analysis: Json }; Returns: string }
      archive_finish: { Args: { p_job: string }; Returns: undefined }
      archive_resolve: {
        Args: {
          p_decision: string
          p_job: string
          p_movie?: string
          p_ordinal: number
          p_review?: string
          p_source?: string
        }
        Returns: undefined
      }
      archive_result: {
        Args: {
          p_candidates?: Json
          p_job: string
          p_ordinal: number
          p_state: string
        }
        Returns: undefined
      }
      archive_undo: { Args: { p_job: string }; Returns: number }
      consume_request_quota: {
        Args: { p_operation: string; p_cost?: number }
        Returns: boolean
      }
      activate_club_activity: {
        Args: { p_activity_id: string }
        Returns: undefined
      }
      activity_window: {
        Args: { p_activity_id: string }
        Returns: {
          window_end: string
          window_start: string
        }[]
      }
      approve_club_join_request: {
        Args: { p_club_id: string; p_user_id: string }
        Returns: undefined
      }
      archive_club_activity: {
        Args: { p_activity_id: string }
        Returns: undefined
      }
      can_view_interaction_target: {
        Args: { p_interaction_target_id: string }
        Returns: boolean
      }
      can_view_profile: { Args: { target_user_id: string }; Returns: boolean }
      can_view_target: {
        Args: {
          p_target_id: string
          p_target_type: Database["public"]["Enums"]["target_kind"]
        }
        Returns: boolean
      }
      claim_due_event_reminders: {
        Args: { p_activity_id?: string; p_limit?: number }
        Returns: {
          activity_id: string
          club_id: string
          club_name: string
          club_slug: string
          event_timezone: string
          location: string
          minutes_before: number
          modality: Database["public"]["Enums"]["event_modality"]
          organizer_id: string
          starts_at: string
          title: string
          user_id: string
        }[]
      }
      claim_pet_nudges: {
        Args: { p_day?: string }
        Returns: {
          kind: string
          name: string
          streak: number | null
          user_id: string
        }[]
      }
      club_is_private: { Args: { p_club_id: string }; Returns: boolean }
      club_member_row_exists: { Args: { p_club_id: string }; Returns: boolean }
      club_role: {
        Args: { p_club_id: string }
        Returns: Database["public"]["Enums"]["club_role"]
      }
      club_unread_counts: {
        Args: never
        Returns: {
          club_id: string
          unread: number
        }[]
      }
      confirm_checkpoint: {
        Args: { p_checkpoint_id: string }
        Returns: undefined
      }
      create_club: {
        Args: {
          p_cover_url: string
          p_description: string
          p_name: string
          p_slug: string
          p_visibility: Database["public"]["Enums"]["club_visibility"]
        }
        Returns: {
          cover_url: string | null
          created_at: string
          description: string | null
          id: string
          name: string
          owner_id: string
          slug: string
          visibility: Database["public"]["Enums"]["club_visibility"]
        }
        SetofOptions: {
          from: "*"
          to: "clubs"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_club_event: {
        Args: {
          p_club_id: string
          p_config?: Json
          p_description?: string
          p_ends_time?: string
          p_event_type?: Database["public"]["Enums"]["club_event_type"]
          p_location?: string
          p_modality?: Database["public"]["Enums"]["event_modality"]
          p_online_url?: string
          p_starts_on?: string
          p_starts_time?: string
          p_timezone?: string
          p_title: string
        }
        Returns: string
      }
      create_club_poll: {
        Args: {
          p_club_id: string
          p_ends_at: string
          p_options: string[]
          p_question: string
        }
        Returns: string
      }
      current_user_role: {
        Args: never
        Returns: Database["public"]["Enums"]["user_role"]
      }
      editions_in_use: { Args: { p_edition_ids: string[] }; Returns: string[] }
      ensure_club_round: {
        Args: {
          p_club_id: string
          p_item_id?: string
          p_item_type?: Database["public"]["Enums"]["item_type"]
          p_prompt?: string
        }
        Returns: string
      }
      filter_unblocked_user_ids: {
        Args: { candidate_ids: string[] }
        Returns: string[]
      }
      finish_club_activity: {
        Args: { p_activity_id: string }
        Returns: undefined
      }
      follow_club_event: {
        Args: { p_activity_id: string; p_remind_minutes_before?: number }
        Returns: undefined
      }
      get_activities_progress: {
        Args: { p_activity_ids: string[] }
        Returns: {
          activity_id: string
          collective_done: number
          collective_total: number
          kind: string
          participants: number
          viewer_done: number
          viewer_total: number
        }[]
      }
      get_activity_diary_passes: {
        Args: { p_activity_id: string }
        Returns: {
          finished_on: string
          item_id: string
          item_type: Database["public"]["Enums"]["item_type"]
          user_id: string
        }[]
      }
      get_club_round_state: {
        Args: { p_club_id: string }
        Returns: {
          day_index: number
          holder_id: string
          house_prompt: string
          period_key: string
          round_author: string
          round_id: string
          round_item_id: string
          round_item_type: Database["public"]["Enums"]["item_type"]
          round_prompt: string
        }[]
      }
      get_companion_state: { Args: { p_tz?: string }; Returns: Json }
      get_burrow_pets: {
        Args: { p_limit?: number }
        Returns: {
          user_id: string
          username: string
          display_name: string | null
          avatar_url: string | null
          pet_name: string
          pet_class: string
          pet_stage: string
          total: number
        }[]
      }
      get_burrow_pets_with_level: {
        Args: { p_limit?: number }
        Returns: {
          user_id: string
          username: string
          display_name: string | null
          avatar_url: string | null
          pet_name: string
          pet_class: string
          pet_stage: string
          pet_level: number
          total: number
        }[]
      }
      get_profile_pet: {
        Args: { p_user_id: string }
        Returns: { pet_name: string; pet_class: string; pet_stage: string }[]
      }
      get_club_burrow_pets: {
        Args: { p_club_id: string }
        Returns: {
          user_id: string
          username: string
          display_name: string | null
          avatar_url: string | null
          pet_name: string
          pet_class: string
          pet_stage: string
          pet_level: number
          total: number
        }[]
      }
      get_list_challenge_progress: {
        Args: { p_activity_id: string }
        Returns: {
          completed_on: string
          item_id: string
          item_type: Database["public"]["Enums"]["item_type"]
          user_id: string
        }[]
      }
      get_pet_adventure_days: {
        Args: never
        Returns: {
          day: string
        }[]
      }
      get_widget_snapshot: { Args: never; Returns: Json }
      has_min_club_role: {
        Args: {
          min: Database["public"]["Enums"]["club_role"]
          p_club_id: string
        }
        Returns: boolean
      }
      has_min_role: {
        Args: { min: Database["public"]["Enums"]["user_role"] }
        Returns: boolean
      }
      has_reached_checkpoint: {
        Args: { p_checkpoint_id: string }
        Returns: boolean
      }
      has_voted_in_club_poll: { Args: { p_post_id: string }; Returns: boolean }
      hydrate_book: {
        Args: {
          p_author?: string
          p_book_id: string
          p_fields?: Json
          p_genres?: string[]
          p_pages_source?: string
          p_published_year?: number
          p_total_pages?: number
          p_wikidata_id?: string
        }
        Returns: undefined
      }
      hydrate_books_bulk: { Args: { p_rows: Json }; Returns: undefined }
      hydrate_movie: {
        Args: {
          p_backdrop_url?: string
          p_cover_url?: string
          p_director?: string
          p_duration_minutes?: number
          p_genres?: string[]
          p_movie_id: string
          p_original_title?: string
          p_release_year?: number
          p_synopsis?: string
          p_title?: string
        }
        Returns: undefined
      }
      hydrate_screens_bulk: {
        Args: { p_item_type: string; p_rows: Json }
        Returns: undefined
      }
      hydrate_series: {
        Args: {
          p_backdrop_url?: string
          p_cover_url?: string
          p_creator?: string
          p_episode_runtime_minutes?: number
          p_genres?: string[]
          p_original_title?: string
          p_release_year?: number
          p_series_id: string
          p_synopsis?: string
          p_title?: string
          p_total_episodes?: number
          p_total_seasons?: number
        }
        Returns: undefined
      }
      is_activity_participant: {
        Args: { p_activity_id: string }
        Returns: boolean
      }
      is_club_member: { Args: { p_club_id: string }; Returns: boolean }
      joint_viewing_accepted_counts: {
        Args: { p_viewing_ids: string[] }
        Returns: {
          accepted_count: number
          viewing_id: string
        }[]
      }
      create_joint_viewing: {
        Args: { p_invitee_ids: string[]; p_pass_id: string }
        Returns: Json
      }
      pet_acorn_state: {
        Args: { p_epoch: string; p_user: string }
        Returns: Json
      }
      respond_joint_viewing: {
        Args: { p_accept: boolean; p_pass_id?: string; p_viewing_id: string }
        Returns: Json
      }
      leave_joint_viewing: { Args: { p_viewing_id: string }; Returns: undefined }
      is_visible_via_club_share: {
        Args: { p_owner_id: string; p_row_id: string; p_source_table: string }
        Returns: boolean
      }
      link_tmdb_saga_item: {
        Args: { p_item_id: string; p_saga_id: string }
        Returns: undefined
      }
      list_club_round_weeks: {
        Args: { p_club_id: string; p_weeks?: number }
        Returns: {
          author_id: string
          period_key: string
          prompt: string
          round_id: string
        }[]
      }
      margin_claim_notices: {
        Args: Record<PropertyKey, never>
        Returns: {
          author_id: string
          chapter_label: string
          encounter_id: string
          item_id: string
          item_type: Database["public"]["Enums"]["item_type"]
          reader_id: string
          target_id: string
        }[]
      }
      merge_book_into: {
        Args: { p_loser: string; p_winner: string }
        Returns: undefined
      }
      moderatable_target_ids: {
        Args: {
          candidate_target_ids: string[]
          candidate_target_type: Database["public"]["Enums"]["target_kind"]
        }
        Returns: string[]
      }
      notify_club_join_request: {
        Args: { p_club_id: string }
        Returns: undefined
      }
      pin_comment: {
        Args: { p_comment_id: string; p_pinned: boolean }
        Returns: undefined
      }
      place_upsert: { Args: { p_input: Json }; Returns: string }
      profile_is_public: { Args: { target_user_id: string }; Returns: boolean }
      ack_celebration: {
        Args: { p_claim_token: string; p_id: string }
        Returns: string
      }
      claim_next_celebration: {
        Args: { p_supported_types: string[] }
        Returns: Json
      }
      pull_pending_celebrations: {
        Args: never
        Returns: {
          event_key: string
          event_type: string
          payload: Json
        }[]
      }
      release_celebration: {
        Args: { p_claim_token: string; p_id: string }
        Returns: string
      }
      register_book_edition: {
        Args: {
          p_book_id: string
          p_cover_url?: string
          p_isbn: string
          p_label?: string
          p_pages?: number
          p_publisher?: string
          p_year?: number
        }
        Returns: string
      }
      register_catalog_item: {
        Args: { p_external_id: string; p_item_type: string }
        Returns: string
      }
      register_verified_book_edition: {
        Args: {
          p_book_id: string
          p_created_by: string
          p_isbn: string
          p_label?: string
          p_publisher?: string
          p_year?: number
          p_pages?: number
          p_cover_url?: string
        }
        Returns: string
      }
      register_catalog_item_by_volume: {
        Args: { p_volume_id: string }
        Returns: string
      }
      register_catalog_items_bulk: {
        Args: { p_external_ids: string[]; p_item_type: string }
        Returns: {
          external_id: string
          id: string
        }[]
      }
      register_manual_catalog_item: {
        Args: {
          p_cover_url?: string
          p_creator?: string
          p_isbn?: string
          p_item_type: string
          p_publisher?: string
          p_title: string
          p_total_pages?: number
          p_year?: number
        }
        Returns: string
      }
      related_posts_by_author: {
        Args: {
          p_anchor_id: string
          p_anchor_type: Database["public"]["Enums"]["post_anchor_type"]
          p_author_id: string
          p_exclude_post_id: string
          p_limit?: number
        }
        Returns: {
          anchor_id: string
          anchor_type: Database["public"]["Enums"]["post_anchor_type"]
          author_id: string
          body: string | null
          created_at: string
          id: string
          is_spoiler: boolean
          kind: Database["public"]["Enums"]["post_kind"]
          source_id: string | null
          source_kind: Database["public"]["Enums"]["post_source_kind"] | null
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "posts"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      release_event_reminders: {
        Args: { p_activity_id: string; p_user_ids: string[] }
        Returns: number
      }
      reorder_activity_checkpoints: {
        Args: { p_activity_id: string; p_checkpoint_ids: string[] }
        Returns: undefined
      }
      report_comment: {
        Args: { p_comment_id: string; p_details?: string; p_reason: string }
        Returns: string
      }
      repr_lang_rank: { Args: { p_lang: string }; Returns: number }
      repr_should_write: {
        Args: {
          p_current: string
          p_field: string
          p_lang: string
          p_meta: Json
        }
        Returns: boolean
      }
      resolve_pending_import: {
        Args: { p_catalog_item_id: string; p_pending_id: string }
        Returns: undefined
      }
      resolve_pet_adventure: {
        Args: {
          p_digest: string
          p_inputs: Json
          p_intent: string
          p_result: Json
          p_reward_order: Json
          p_user: string
        }
        Returns: {
          adventure_day: string | null
          attempt: number | null
          content_hash: string
          created_at: string
          digest: string | null
          enemy_id: string
          id: string
          inputs: Json | null
          intent_id: string
          kind: string
          resolved_at: string | null
          result: Json | null
          reward: Json | null
          ruleset_version: string
          seed: string
          snapshot: Json
          status: string
          user_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "pet_battles"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      sane_int: { Args: { hi: number; lo: number; v: number }; Returns: number }
      save_saga_route: {
        Args: { p_entries: Json; p_route_id: string }
        Returns: undefined
      }
      save_saga_sequence: {
        Args: {
          p_blocks: Json
          p_entries: Json
          p_removed: Json
          p_saga_id: string
          p_tandems: Json
          p_window_subjects: Json
          p_windows: Json
        }
        Returns: undefined
      }
      set_activity_completion_mode: {
        Args: { p_activity_id: string; p_mode: string }
        Returns: undefined
      }
      set_club_event_reminder: {
        Args: { p_activity_id: string; p_remind_minutes_before: number }
        Returns: undefined
      }
      set_club_event_state: {
        Args: {
          p_activity_id: string
          p_state: Database["public"]["Enums"]["club_event_state"]
        }
        Returns: undefined
      }
      set_club_member_role: {
        Args: {
          p_club_id: string
          p_role: Database["public"]["Enums"]["club_role"]
          p_user_id: string
        }
        Returns: undefined
      }
      set_pet_camp_scene: {
        Args: { p_scene: string | null; p_user: string }
        Returns: string | null
      }
      spawn_linked_activity: {
        Args: {
          p_from_item_id?: string
          p_from_item_type?: Database["public"]["Enums"]["item_type"]
          p_kind: Database["public"]["Enums"]["activity_kind"]
          p_parent_activity_id: string
          p_title: string
        }
        Returns: string
      }
      set_pet_equipment: {
        Args: { p_user: string; p_slot: string; p_copy: string | null }
        Returns: Database["public"]["Tables"]["pet_loadout"]["Row"][]
        SetofOptions: { from: "*"; to: "pet_loadout"; isOneToOne: false; isSetofReturn: true }
      }
      start_pet_training: {
        Args: { p_user: string; p_intent: string; p_seed: string; p_enemy: string; p_ruleset_version: string; p_content_hash: string; p_snapshot: Json }
        Returns: Database["public"]["Tables"]["pet_battles"]["Row"][]
        SetofOptions: { from: "*"; to: "pet_battles"; isOneToOne: false; isSetofReturn: true }
      }
      start_pet_adventure: {
        Args: {
          p_content_hash: string
          p_enemies: string
          p_intent: string
          p_ruleset_version: string
          p_seed: string
          p_snapshot: Json
          p_user: string
        }
        Returns: {
          adventure_day: string | null
          attempt: number | null
          content_hash: string
          created_at: string
          digest: string | null
          enemy_id: string
          id: string
          inputs: Json | null
          intent_id: string
          kind: string
          resolved_at: string | null
          result: Json | null
          reward: Json | null
          ruleset_version: string
          seed: string
          snapshot: Json
          status: string
          user_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "pet_battles"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      sync_tmdb_saga_items: {
        Args: { p_items: Json; p_saga_id: string }
        Returns: undefined
      }
      transfer_club_ownership: {
        Args: { p_club_id: string; p_new_owner_id: string }
        Returns: undefined
      }
      unconfirm_checkpoint: {
        Args: { p_checkpoint_id: string }
        Returns: undefined
      }
      unfollow_club_event: {
        Args: { p_activity_id: string }
        Returns: undefined
      }
      update_activity_config: {
        Args: { p_activity_id: string; p_config: Json }
        Returns: undefined
      }
      update_activity_details: {
        Args: {
          p_activity_id: string
          p_description: string
          p_ends_on: string
          p_starts_on: string
          p_title: string
        }
        Returns: undefined
      }
      update_club_event: {
        Args: {
          p_activity_id: string
          p_config?: Json
          p_description?: string
          p_ends_time?: string
          p_location?: string
          p_modality?: Database["public"]["Enums"]["event_modality"]
          p_online_url?: string
          p_starts_on?: string
          p_starts_time?: string
          p_timezone?: string
          p_title: string
        }
        Returns: undefined
      }
      users_are_blocked: { Args: { other_user_id: string }; Returns: boolean }
      vote_club_poll: {
        Args: { p_option_id: string; p_post_id: string }
        Returns: undefined
      }
          experience_read_journal: { Args: { p_id: string }; Returns: Json }
          experience_write_journal: { Args: { p_id?: string; p_revision?: number; p_input: Json; p_body: Json }; Returns: Json }
          experience_album_index: { Args: { p_ids: string[] }; Returns: Json }
          experience_create: { Args: { p_input: Json }; Returns: Json }
      experience_remove_moment: {
        Args: { p_id: string; p_moment_id: string; p_revision: number }
        Returns: Json
      }
      experience_reorder_moments: {
        Args: { p_id: string; p_ordered_ids: string[]; p_revision: number }
        Returns: Json
      }
      experience_save_moment: {
        Args: { p_id: string; p_input: Json; p_revision: number }
        Returns: Json
      }
      experience_update: {
        Args: { p_id: string; p_input: Json; p_revision: number }
        Returns: Json
      }
      experience_add_guest: {
        Args: { p_id: string; p_name: string }
        Returns: Json
      }
      experience_invite: {
        Args: { p_id: string; p_user_id: string }
        Returns: Json
      }
      experience_remove_participant: {
        Args: { p_participant_id: string }
        Returns: Json
      }
      experience_respond_invitation: {
        Args: { p_participant_id: string; p_response: string }
        Returns: Json
      }
      experience_set_attendance: {
        Args: { p_drop_reviews?: boolean; p_moment_id: string; p_state: string }
        Returns: Json
      }
      experience_set_favorite: {
        Args: { p_id: string; p_moment_id?: string }
        Returns: Json
      }
      experience_set_guest_attendance: {
        Args: { p_moment_id: string; p_participant_id: string; p_state: string }
        Returns: Json
      }
      experience_set_share_identity: {
        Args: { p_enabled: boolean; p_id: string }
        Returns: Json
      }
      get_experience_invitations: {
        Args: never
        Returns: {
          avatar_url: string
          creator_id: string
          display_name: string
          ends_on: string
          experience_id: string
          participant_id: string
          starts_on: string
          title: string
          username: string
        }[]
      }
      experience_ack_photo_cleanup: {
        Args: { p_path: string }
        Returns: undefined
      }
      experience_can_read_photo: {
        Args: { p_photo_id: string }
        Returns: boolean
      }
      experience_cancel_photo: { Args: { p_photo_id: string }; Returns: Json }
      experience_cleanup_pending_photos: {
        Args: { p_before: string; p_limit?: number }
        Returns: Json
      }
      experience_delete_photo: { Args: { p_photo_id: string }; Returns: Json }
      experience_finish_photo: { Args: { p_photo_id: string }; Returns: Json }
      experience_photo_cleanup_candidate: {
        Args: { p_path: string }
        Returns: boolean
      }
      experience_queue_photo_cleanup: {
        Args: { p_path: string }
        Returns: undefined
      }
      experience_reserve_photo: {
        Args: { p_id: string; p_mime?: string; p_moment_id?: string }
        Returns: Json
      }
      experience_set_cover: {
        Args: { p_id: string; p_photo_id?: string }
        Returns: Json
      }
      experience_set_photo_sharing: {
        Args: { p_enabled: boolean; p_photo_id: string }
        Returns: Json
      }
      get_experience_cover_photos: { Args: { p_ids: string[] }; Returns: Json }
      get_experience_orphan_photos: {
        Args: never
        Returns: {
          created_at: string
          id: string
        }[]
      }
      get_experience_photo_cleanup: {
        Args: { p_before: string; p_limit?: number }
        Returns: {
          storage_path: string
        }[]
      }
      get_experience_visible_photos: { Args: { p_id: string }; Returns: Json }
      moderation_photo_is_evidence: {
        Args: { p_path: string }
        Returns: boolean
      }
      admin_moderation_photo: { Args: { p_photo_id: string }; Returns: Json }
      experience_publish: { Args: { p_id: string }; Returns: Json }
      experience_report: {
        Args: { p_details?: string; p_id: string; p_reason: string }
        Returns: Json
      }
      experience_unpublish: { Args: { p_id: string }; Returns: Json }
      get_experience_publication: { Args: { p_id: string }; Returns: string }
      get_profile_experiences: {
        Args: {
          p_after_created?: string
          p_after_id?: string
          p_kind?: string
          p_state?: string
          p_user_id: string
        }
        Returns: {
          audience: string
          cover_photo_id: string | null
          created_at: string
          creator_id: string
          ends_on: string | null
          id: string
          revision: number
          shape: string
          starts_on: string | null
          state: string
          title: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "experiences"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      experience_can_preview_own_photo: {
        Args: { p_photo_id: string }
        Returns: boolean
      }
      get_experience_companions: {
        Args: never
        Returns: {
          avatar_url: string
          display_name: string
          guest_name: string
          id: string
          user_id: string
          username: string
        }[]
      }
      get_experience_own_memberships: {
        Args: never
        Returns: {
          created_at: string
          experience_id: string
          participant_id: string
          share_identity: boolean
          title: string
        }[]
      }
      experience_delete_moment_review: {
        Args: { p_review_id: string }
        Returns: Json
      }
      experience_publish_review: { Args: { p_review_id: string }; Returns: Json }
      experience_report_review: {
        Args: { p_details?: string; p_reason: string; p_review_id: string }
        Returns: Json
      }
      experience_save_moment_review: {
        Args: { p_body: string; p_moment_id: string; p_rating: number }
        Returns: Json
      }
      experience_set_review_sharing: {
        Args: { p_enabled: boolean; p_review_id: string }
        Returns: Json
      }
      experience_unpublish_review: {
        Args: { p_review_id: string }
        Returns: Json
      }
      get_experience_rating_summaries: {
        Args: { p_ids: string[] }
        Returns: {
          avg_rating: number
          experience_id: string
          moment_id: string
          rating_count: number
        }[]
      }
      get_experience_review_publications: {
        Args: { p_ids: string[] }
        Returns: {
          post_id: string
          review_id: string
        }[]
      }
      get_own_experiences_ranked: {
        Args: {
          p_companion?: string
          p_kind?: string
          p_offset?: number
          p_state?: string
        }
        Returns: {
          audience: string
          cover_photo_id: string | null
          created_at: string
          creator_id: string
          ends_on: string | null
          id: string
          revision: number
          shape: string
          starts_on: string | null
          state: string
          title: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "experiences"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      mark_wrap_up_seen: {
        Args: { p_kind: Database["public"]["Enums"]["wrap_up_kind"] }
        Returns: undefined
      }
      publish_wrap_up: {
        Args: { p_kind: Database["public"]["Enums"]["wrap_up_kind"] }
        Returns: string
      }
      unpublish_wrap_up: {
        Args: { p_kind: Database["public"]["Enums"]["wrap_up_kind"] }
        Returns: undefined
      }
}
    Enums: {
      activity_kind:
        | "buddy_read"
        | "tierlist"
        | "list_challenge"
        | "criteria_challenge"
        | "evento"
      activity_status: "proposed" | "active" | "finished" | "archived"
      club_event_state: "programado" | "cancelado" | "pospuesto"
      club_event_type: "encuentro" | "lanzamiento" | "fecha_destacada"
      club_member_status: "invited" | "active" | "requested"
      club_post_kind: "text" | "activity_share" | "poll"
      club_role: "member" | "moderator" | "owner"
      club_visibility: "public" | "private"
      content_report_reason:
        | "spam"
        | "harassment"
        | "spoiler"
        | "hate"
        | "other"
      event_modality: "presencial" | "online" | "hibrida"
      follow_status: "pending" | "accepted"
      interaction_audience_kind:
        | "profile"
        | "club_member"
        | "activity_participant"
        | "checkpoint_reached"
      item_type: "book" | "movie" | "series"
      margin_audience: "followers" | "person"
      margin_found_via: "progress" | "finish" | "retro"
      media_status: "planned" | "in_progress" | "completed" | "dropped"
      notification_type:
        "follow_request" | "new_follower" | "follow_accepted" | "review_liked" | "review_commented" | "club_join_request" | "club_join_approved" | "club_invite" | "club_invite_accepted" | "club_post" | "club_post_liked" | "club_post_commented" | "comment_liked" | "club_activity_proposed" | "club_activity_activated" | "club_activity_spawned" | "club_event_created" | "mentioned" | "activity_liked" | "activity_commented" | "checkpoint_commented" | "club_round_proposed" | "club_round_commented" | "club_round_liked" | "followed_finished" | "followed_session" | "followed_episode" | "followed_added" | "club_event_reminder" | "club_event_updated" | "club_event_cancelled" | "thought_commented" | "thought_liked" | "post_commented" | "post_liked" | "followed_started" | "followed_dropped" | "followed_thought" | "joint_viewing_invite" | "joint_viewing_accepted" | "experience_invited" | "experience_accepted" | "followed_experience" | "experience_reviewed" | "margin_note_dedicated" | "margin_commented" | "margin_liked" | "release_reminder" | "release_updated" | "release_cancelled"
      pass_dropped_reason:
        | "no_enganchado"
        | "aburrido"
        | "no_es_momento"
        | "no_esperado"
        | "otro"
      pending_import_status: "pending" | "resolved" | "dismissed"
      post_anchor_type: "book" | "movie" | "series" | "saga" | "person" | "experience" | "wrap_up"
      post_kind:
        "started" | "finished" | "dropped" | "progressed" | "watched" | "thought" | "joint" | "experience" | "experience_review" | "wrap_up"
      post_source_kind:
        | "pass"
        | "progress_session"
        | "episode_watch"
        | "joint_viewing"
        | "experience_review"
        | "wrap_up_share"
      push_channel: "web"
      push_platform: "web_push" | "fcm_android" | "apns_ios"
      saga_item_role:
        | "precuela"
        | "novela_corta"
        | "relato"
        | "spin_off"
        | "companero"
        | "crossover"
      saga_placement: "fijo" | "libre" | "anclado"
      saga_tandem_mode: "simultaneo" | "indistinto"
      saga_window_reason: "spoiler" | "contexto"
      target_kind:
        "diary_entry" | "episode_watch" | "club_post" | "comment" | "activity_checkpoint" | "club_activity" | "pass" | "progress_session" | "club_round" | "thought" | "post" | "experience" | "experience_review" | "margin_encounter"
      thought_anchor_type: "book" | "movie" | "series" | "saga" | "person"
      user_role: "user" | "collaborator" | "admin"
      wrap_up_kind: "week" | "month" | "year"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      activity_kind: [
        "buddy_read",
        "tierlist",
        "list_challenge",
        "criteria_challenge",
        "evento",
      ],
      activity_status: ["proposed", "active", "finished", "archived"],
      club_event_state: ["programado", "cancelado", "pospuesto"],
      club_event_type: ["encuentro", "lanzamiento", "fecha_destacada"],
      club_member_status: ["invited", "active", "requested"],
      club_post_kind: ["text", "activity_share", "poll"],
      club_role: ["member", "moderator", "owner"],
      club_visibility: ["public", "private"],
      content_report_reason: ["spam", "harassment", "spoiler", "hate", "other"],
      event_modality: ["presencial", "online", "hibrida"],
      follow_status: ["pending", "accepted"],
      interaction_audience_kind: [
        "profile",
        "club_member",
        "activity_participant",
        "checkpoint_reached",
      ],
      item_type: ["book", "movie", "series"],
      margin_audience: ["followers", "person"],
      margin_found_via: ["progress", "finish", "retro"],
      media_status: ["planned", "in_progress", "completed", "dropped"],
      notification_type: ["follow_request", "new_follower", "follow_accepted", "review_liked", "review_commented", "club_join_request", "club_join_approved", "club_invite", "club_invite_accepted", "club_post", "club_post_liked", "club_post_commented", "comment_liked", "club_activity_proposed", "club_activity_activated", "club_activity_spawned", "club_event_created", "mentioned", "activity_liked", "activity_commented", "checkpoint_commented", "club_round_proposed", "club_round_commented", "club_round_liked", "followed_finished", "followed_session", "followed_episode", "followed_added", "club_event_reminder", "club_event_updated", "club_event_cancelled", "thought_commented", "thought_liked", "post_commented", "post_liked", "followed_started", "followed_dropped", "followed_thought", "joint_viewing_invite", "joint_viewing_accepted", "experience_invited", "experience_accepted", "followed_experience", "experience_reviewed", "margin_note_dedicated", "margin_commented", "margin_liked", "release_reminder", "release_updated", "release_cancelled"],
      pass_dropped_reason: [
        "no_enganchado",
        "aburrido",
        "no_es_momento",
        "no_esperado",
        "otro",
      ],
      pending_import_status: ["pending", "resolved", "dismissed"],
      post_anchor_type: ["book", "movie", "series", "saga", "person", "experience", "wrap_up"],
      post_kind: ["started", "finished", "dropped", "progressed", "watched", "thought", "joint", "experience", "experience_review", "wrap_up"],
      post_source_kind: [
        "pass",
        "progress_session",
        "episode_watch",
        "joint_viewing",
        "experience_review",
        "wrap_up_share",
      ],
      push_channel: ["web"],
      push_platform: ["web_push", "fcm_android", "apns_ios"],
      saga_item_role: [
        "precuela",
        "novela_corta",
        "relato",
        "spin_off",
        "companero",
        "crossover",
      ],
      saga_placement: ["fijo", "libre", "anclado"],
      saga_tandem_mode: ["simultaneo", "indistinto"],
      saga_window_reason: ["spoiler", "contexto"],
      target_kind: ["diary_entry", "episode_watch", "club_post", "comment", "activity_checkpoint", "club_activity", "pass", "progress_session", "club_round", "thought", "post", "experience", "experience_review", "margin_encounter"],
      thought_anchor_type: ["book", "movie", "series", "saga", "person"],
      user_role: ["user", "collaborator", "admin"],
      wrap_up_kind: ["week", "month", "year"],
    },
  },
} as const
