export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      ad_link_pages: {
        Row: {
          added_at: string
          added_by: string | null
          handle: string
          removed_at: string | null
          removed_by: string | null
          title: string
        }
        Insert: {
          added_at?: string
          added_by?: string | null
          handle: string
          removed_at?: string | null
          removed_by?: string | null
          title: string
        }
        Update: {
          added_at?: string
          added_by?: string | null
          handle?: string
          removed_at?: string | null
          removed_by?: string | null
          title?: string
        }
        Relationships: []
      }
      change_events: {
        Row: {
          action: string
          actor_id: string | null
          actor_label: string
          after: Json | null
          area: string
          before: Json | null
          id: string
          occurred_at: string
          op: string | null
          run_id: string | null
          search: unknown
          source_key: string | null
          summary: string
          target_id: string
          target_kind: string
          target_label: string | null
          theme_id: string | null
        }
        Insert: {
          action: string
          actor_id?: string | null
          actor_label: string
          after?: Json | null
          area: string
          before?: Json | null
          id?: string
          occurred_at?: string
          op?: string | null
          run_id?: string | null
          search?: unknown
          source_key?: string | null
          summary: string
          target_id: string
          target_kind: string
          target_label?: string | null
          theme_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          actor_label?: string
          after?: Json | null
          area?: string
          before?: Json | null
          id?: string
          occurred_at?: string
          op?: string | null
          run_id?: string | null
          search?: unknown
          source_key?: string | null
          summary?: string
          target_id?: string
          target_kind?: string
          target_label?: string | null
          theme_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "change_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "change_events_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "job_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      drafts: {
        Row: {
          area: string
          author_id: string | null
          body: Json
          key: string
          updated_at: string
        }
        Insert: {
          area: string
          author_id?: string | null
          body: Json
          key: string
          updated_at?: string
        }
        Update: {
          area?: string
          author_id?: string | null
          body?: Json
          key?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "drafts_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
        ]
      }
      gift_card_customer_orders: {
        Row: {
          cancelled_at: string | null
          counted_amount: number
          counts: boolean
          created_at_shop: string | null
          customer_gid: string
          financial_status: string | null
          fulfillment_status: string | null
          is_rto: boolean
          line_summary: string | null
          order_gid: string
          order_name: string | null
          refunded: number | null
          skip_reason: string | null
          synced_at: string
          total: number | null
          updated_at_shop: string | null
        }
        Insert: {
          cancelled_at?: string | null
          counted_amount?: number
          counts: boolean
          created_at_shop?: string | null
          customer_gid: string
          financial_status?: string | null
          fulfillment_status?: string | null
          is_rto?: boolean
          line_summary?: string | null
          order_gid: string
          order_name?: string | null
          refunded?: number | null
          skip_reason?: string | null
          synced_at?: string
          total?: number | null
          updated_at_shop?: string | null
        }
        Update: {
          cancelled_at?: string | null
          counted_amount?: number
          counts?: boolean
          created_at_shop?: string | null
          customer_gid?: string
          financial_status?: string | null
          fulfillment_status?: string | null
          is_rto?: boolean
          line_summary?: string | null
          order_gid?: string
          order_name?: string | null
          refunded?: number | null
          skip_reason?: string | null
          synced_at?: string
          total?: number | null
          updated_at_shop?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "gift_card_customer_orders_customer_gid_fkey"
            columns: ["customer_gid"]
            isOneToOne: false
            referencedRelation: "gift_card_customers"
            referencedColumns: ["customer_gid"]
          },
        ]
      }
      gift_card_customers: {
        Row: {
          city: string | null
          counted_orders: number
          counted_spent: number
          created_at: string
          customer_gid: string
          display_name: string
          first_order_at: string | null
          last_order_at: string | null
          last_synced_at: string | null
          orders_count: number
          shopify_spent: number | null
          updated_at: string
        }
        Insert: {
          city?: string | null
          counted_orders?: number
          counted_spent?: number
          created_at?: string
          customer_gid: string
          display_name: string
          first_order_at?: string | null
          last_order_at?: string | null
          last_synced_at?: string | null
          orders_count?: number
          shopify_spent?: number | null
          updated_at?: string
        }
        Update: {
          city?: string | null
          counted_orders?: number
          counted_spent?: number
          created_at?: string
          customer_gid?: string
          display_name?: string
          first_order_at?: string | null
          last_order_at?: string | null
          last_synced_at?: string | null
          orders_count?: number
          shopify_spent?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      gift_card_events: {
        Row: {
          actor: string
          amount: number | null
          created_at: string
          event: string
          gift_card_id: string | null
          gift_card_order_id: string | null
          id: number
          meta: Json
          program_id: string | null
          run_id: string | null
        }
        Insert: {
          actor?: string
          amount?: number | null
          created_at?: string
          event: string
          gift_card_id?: string | null
          gift_card_order_id?: string | null
          id?: number
          meta?: Json
          program_id?: string | null
          run_id?: string | null
        }
        Update: {
          actor?: string
          amount?: number | null
          created_at?: string
          event?: string
          gift_card_id?: string | null
          gift_card_order_id?: string | null
          id?: number
          meta?: Json
          program_id?: string | null
          run_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "gift_card_events_gift_card_id_fkey"
            columns: ["gift_card_id"]
            isOneToOne: false
            referencedRelation: "gift_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gift_card_events_gift_card_order_id_fkey"
            columns: ["gift_card_order_id"]
            isOneToOne: false
            referencedRelation: "gift_card_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gift_card_events_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "gift_card_programs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gift_card_events_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "job_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      gift_card_grants: {
        Row: {
          actor: string | null
          batch_id: string
          created_at: string
          customer_gid: string
          gift_card_gid: string | null
          gift_card_id: string | null
          id: string
          program_id: string
          run_id: string | null
          status: string
          updated_at: string
        }
        Insert: {
          actor?: string | null
          batch_id: string
          created_at?: string
          customer_gid: string
          gift_card_gid?: string | null
          gift_card_id?: string | null
          id?: string
          program_id: string
          run_id?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          actor?: string | null
          batch_id?: string
          created_at?: string
          customer_gid?: string
          gift_card_gid?: string | null
          gift_card_id?: string | null
          id?: string
          program_id?: string
          run_id?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "gift_card_grants_gift_card_id_fkey"
            columns: ["gift_card_id"]
            isOneToOne: false
            referencedRelation: "gift_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gift_card_grants_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "gift_card_programs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gift_card_grants_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "job_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      gift_card_orders: {
        Row: {
          amount: number
          claimed_at: string
          currency: string
          customer_gid: string | null
          expires_on: string | null
          gift_card_gid: string | null
          gift_card_id: string | null
          id: string
          issued_at: string | null
          not_eligible_reason: string | null
          notified: boolean
          order_gid: string
          order_name: string
          program: string
          program_id: string | null
          revoke_reason: string | null
          revoked_at: string | null
          run_id: string | null
          status: string
          updated_at: string
          used_before_revoke: number | null
        }
        Insert: {
          amount: number
          claimed_at?: string
          currency?: string
          customer_gid?: string | null
          expires_on?: string | null
          gift_card_gid?: string | null
          gift_card_id?: string | null
          id?: string
          issued_at?: string | null
          not_eligible_reason?: string | null
          notified?: boolean
          order_gid: string
          order_name: string
          program: string
          program_id?: string | null
          revoke_reason?: string | null
          revoked_at?: string | null
          run_id?: string | null
          status?: string
          updated_at?: string
          used_before_revoke?: number | null
        }
        Update: {
          amount?: number
          claimed_at?: string
          currency?: string
          customer_gid?: string | null
          expires_on?: string | null
          gift_card_gid?: string | null
          gift_card_id?: string | null
          id?: string
          issued_at?: string | null
          not_eligible_reason?: string | null
          notified?: boolean
          order_gid?: string
          order_name?: string
          program?: string
          program_id?: string | null
          revoke_reason?: string | null
          revoked_at?: string | null
          run_id?: string | null
          status?: string
          updated_at?: string
          used_before_revoke?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "gift_card_issues_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "job_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gift_card_orders_gift_card_id_fkey"
            columns: ["gift_card_id"]
            isOneToOne: false
            referencedRelation: "gift_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gift_card_orders_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "gift_card_programs"
            referencedColumns: ["id"]
          },
        ]
      }
      gift_card_programs: {
        Row: {
          card_value: number
          combine_with_offers: boolean
          created_at: string
          created_by: string | null
          currency: string
          design: Json
          id: string
          min_order_value: number | null
          name: string
          note_prefix: string
          notify_customer: boolean
          send_after: string
          slug: string
          status: string
          trigger_product_gids: string[]
          trigger_type: string
          updated_at: string
          validity_days: number | null
        }
        Insert: {
          card_value: number
          combine_with_offers?: boolean
          created_at?: string
          created_by?: string | null
          currency?: string
          design?: Json
          id?: string
          min_order_value?: number | null
          name: string
          note_prefix: string
          notify_customer?: boolean
          send_after?: string
          slug: string
          status?: string
          trigger_product_gids?: string[]
          trigger_type: string
          updated_at?: string
          validity_days?: number | null
        }
        Update: {
          card_value?: number
          combine_with_offers?: boolean
          created_at?: string
          created_by?: string | null
          currency?: string
          design?: Json
          id?: string
          min_order_value?: number | null
          name?: string
          note_prefix?: string
          notify_customer?: boolean
          send_after?: string
          slug?: string
          status?: string
          trigger_product_gids?: string[]
          trigger_type?: string
          updated_at?: string
          validity_days?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "gift_card_programs_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
        ]
      }
      gift_cards: {
        Row: {
          balance: number
          created_at: string
          currency: string
          customer_gid: string | null
          disabled_at: string | null
          disabled_reason: string | null
          expires_on: string | null
          id: string
          initial_value: number
          issued_at: string | null
          last_characters: string
          last_synced_at: string | null
          note: string | null
          notified_at: string | null
          program_id: string | null
          shopify_gift_card_gid: string
          source: string
          status: string
          updated_at: string
        }
        Insert: {
          balance: number
          created_at?: string
          currency?: string
          customer_gid?: string | null
          disabled_at?: string | null
          disabled_reason?: string | null
          expires_on?: string | null
          id?: string
          initial_value: number
          issued_at?: string | null
          last_characters: string
          last_synced_at?: string | null
          note?: string | null
          notified_at?: string | null
          program_id?: string | null
          shopify_gift_card_gid: string
          source?: string
          status?: string
          updated_at?: string
        }
        Update: {
          balance?: number
          created_at?: string
          currency?: string
          customer_gid?: string | null
          disabled_at?: string | null
          disabled_reason?: string | null
          expires_on?: string | null
          id?: string
          initial_value?: number
          issued_at?: string | null
          last_characters?: string
          last_synced_at?: string | null
          note?: string | null
          notified_at?: string | null
          program_id?: string | null
          shopify_gift_card_gid?: string
          source?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "gift_cards_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "gift_card_programs"
            referencedColumns: ["id"]
          },
        ]
      }
      job_runs: {
        Row: {
          actor_id: string | null
          error: string | null
          finished_at: string | null
          id: string
          job_key: string
          parent_run_id: string | null
          started_at: string
          status: Database["public"]["Enums"]["run_status"]
          summary: Json
          trigger: Database["public"]["Enums"]["run_trigger"]
        }
        Insert: {
          actor_id?: string | null
          error?: string | null
          finished_at?: string | null
          id?: string
          job_key: string
          parent_run_id?: string | null
          started_at?: string
          status?: Database["public"]["Enums"]["run_status"]
          summary?: Json
          trigger: Database["public"]["Enums"]["run_trigger"]
        }
        Update: {
          actor_id?: string | null
          error?: string | null
          finished_at?: string | null
          id?: string
          job_key?: string
          parent_run_id?: string | null
          started_at?: string
          status?: Database["public"]["Enums"]["run_status"]
          summary?: Json
          trigger?: Database["public"]["Enums"]["run_trigger"]
        }
        Relationships: [
          {
            foreignKeyName: "job_runs_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_runs_job_key_fkey"
            columns: ["job_key"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "job_runs_parent_run_id_fkey"
            columns: ["parent_run_id"]
            isOneToOne: false
            referencedRelation: "job_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      jobs: {
        Row: {
          enabled: boolean
          key: string
          owner_id: string | null
          schedule: string | null
          state: Json
          title: string
          updated_at: string
        }
        Insert: {
          enabled?: boolean
          key: string
          owner_id?: string | null
          schedule?: string | null
          state?: Json
          title: string
          updated_at?: string
        }
        Update: {
          enabled?: boolean
          key?: string
          owner_id?: string | null
          schedule?: string | null
          state?: Json
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "jobs_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
        ]
      }
      members: {
        Row: {
          added_at: string
          email: string
          id: string
          invited_by: string | null
          last_login_at: string | null
          name: string
          notes: string | null
          picture_url: string | null
          position: string | null
          role: Database["public"]["Enums"]["member_role"]
          sort_order: number | null
          status: string
          updated_at: string
        }
        Insert: {
          added_at?: string
          email: string
          id?: string
          invited_by?: string | null
          last_login_at?: string | null
          name: string
          notes?: string | null
          picture_url?: string | null
          position?: string | null
          role: Database["public"]["Enums"]["member_role"]
          sort_order?: number | null
          status?: string
          updated_at?: string
        }
        Update: {
          added_at?: string
          email?: string
          id?: string
          invited_by?: string | null
          last_login_at?: string | null
          name?: string
          notes?: string | null
          picture_url?: string | null
          position?: string | null
          role?: Database["public"]["Enums"]["member_role"]
          sort_order?: number | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "members_invited_by_fkey"
            columns: ["invited_by"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
        ]
      }
      nav_rank_rules: {
        Row: {
          collection_handle: string
          reason: string | null
          rule: string
          set_at: string
          set_by: string | null
        }
        Insert: {
          collection_handle: string
          reason?: string | null
          rule: string
          set_at?: string
          set_by?: string | null
        }
        Update: {
          collection_handle?: string
          reason?: string | null
          rule?: string
          set_at?: string
          set_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "nav_rank_rules_set_by_fkey"
            columns: ["set_by"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
        ]
      }
      snapshots: {
        Row: {
          bytes: number
          change_id: string | null
          created_at: string
          id: string
          key: string
          run_id: string | null
          sha256: string
          storage_path: string
          theme_id: string | null
        }
        Insert: {
          bytes: number
          change_id?: string | null
          created_at?: string
          id?: string
          key: string
          run_id?: string | null
          sha256: string
          storage_path: string
          theme_id?: string | null
        }
        Update: {
          bytes?: number
          change_id?: string | null
          created_at?: string
          id?: string
          key?: string
          run_id?: string | null
          sha256?: string
          storage_path?: string
          theme_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "snapshots_change_id_fkey"
            columns: ["change_id"]
            isOneToOne: false
            referencedRelation: "change_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "snapshots_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "job_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      upload_rows: {
        Row: {
          error: string | null
          raw: Json
          row_no: number
          run_id: string
          status: string
        }
        Insert: {
          error?: string | null
          raw: Json
          row_no: number
          run_id: string
          status: string
        }
        Update: {
          error?: string | null
          raw?: Json
          row_no?: number
          run_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "upload_rows_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "job_runs"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      apply_retention: { Args: never; Returns: undefined }
      close_stale_runs: { Args: never; Returns: number }
      gift_card_customer_list: {
        Args: {
          p_fresh: boolean
          p_limit: number
          p_min: number
          p_min_inclusive: boolean
          p_min_orders: number
          p_offset: number
          p_program?: string
          p_since?: string
        }
        Returns: Json
      }
      gift_card_customer_list_range: {
        Args: {
          p_fresh: boolean
          p_from?: string
          p_limit: number
          p_min: number
          p_min_inclusive: boolean
          p_min_orders: number
          p_offset: number
          p_program?: string
          p_to?: string
        }
        Returns: Json
      }
      recompute_gift_card_customers: {
        Args: { p_customers: string[] }
        Returns: number
      }
    }
    Enums: {
      member_role: "admin" | "uploader" | "graphic" | "wallet" | "wallet_lead" | "performance"
      run_status: "running" | "ok" | "partial" | "failed" | "refused"
      run_trigger: "cron" | "manual" | "retry"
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
      member_role: ["admin", "uploader", "graphic", "wallet", "wallet_lead", "performance"],
      run_status: ["running", "ok", "partial", "failed", "refused"],
      run_trigger: ["cron", "manual", "retry"],
    },
  },
} as const
