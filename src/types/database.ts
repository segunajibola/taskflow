
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "app_admins": {
                  Row: {
                    "created_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"calendar_feeds": {
                  Row: {
                    "created_at": string,"last_fetched_at": string | null,"token": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"last_fetched_at"?: string | null,"token": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"last_fetched_at"?: string | null,"token"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"categories": {
                  Row: {
                    "created_at": string,"id": string,"name": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"name": string,"user_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"name"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"connections": {
                  Row: {
                    "created_at": string,"friend_id": string,"muted": boolean,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"friend_id": string,"muted"?: boolean,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"friend_id"?: string,"muted"?: boolean,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"invites": {
                  Row: {
                    "created_at": string,"expires_at": string | null,"inviter_id": string,"token": string,"used_at": string | null,"used_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"expires_at"?: string | null,"inviter_id": string,"token": string,"used_at"?: string | null,"used_by"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"expires_at"?: string | null,"inviter_id"?: string,"token"?: string,"used_at"?: string | null,"used_by"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"notification_logs": {
                  Row: {
                    "error": string | null,"id": string,"kind": string,"reminder_id": string | null,"sent_at": string,"status": Database["public"]['Enums']["notification_status"],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "error"?: string | null,"id"?: string,"kind"?: string,"reminder_id"?: string | null,"sent_at"?: string,"status": Database["public"]['Enums']["notification_status"],"user_id": string
                  }
                  Update: {
                    "error"?: string | null,"id"?: string,"kind"?: string,"reminder_id"?: string | null,"sent_at"?: string,"status"?: Database["public"]['Enums']["notification_status"],"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notification_logs_reminder_id_fkey"
      columns: ["reminder_id"]
isOneToOne: false
      referencedRelation: "reminders"
      referencedColumns: ["id"]
    }
                  ]
                },"nudges": {
                  Row: {
                    "id": string,"recipient_id": string,"sender_id": string,"sent_at": string,"task_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"recipient_id": string,"sender_id": string,"sent_at"?: string,"task_id": string
                  }
                  Update: {
                    "id"?: string,"recipient_id"?: string,"sender_id"?: string,"sent_at"?: string,"task_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "nudges_task_id_fkey"
      columns: ["task_id"]
isOneToOne: false
      referencedRelation: "tasks"
      referencedColumns: ["id"]
    }
                  ]
                },"points_ledger": {
                  Row: {
                    "created_at": string,"id": string,"on_time": boolean,"points": number,"reason": string,"related_user": string | null,"task_id": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"on_time"?: boolean,"points": number,"reason": string,"related_user"?: string | null,"task_id"?: string | null,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"on_time"?: boolean,"points"?: number,"reason"?: string,"related_user"?: string | null,"task_id"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"profiles": {
                  Row: {
                    "created_at": string,"daily_summary_enabled": boolean,"daily_summary_last_sent": string | null,"daily_summary_time": string,"full_name": string | null,"id": string,"notifications_enabled": boolean,"timezone": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"daily_summary_enabled"?: boolean,"daily_summary_last_sent"?: string | null,"daily_summary_time"?: string,"full_name"?: string | null,"id": string,"notifications_enabled"?: boolean,"timezone"?: string
                  }
                  Update: {
                    "created_at"?: string,"daily_summary_enabled"?: boolean,"daily_summary_last_sent"?: string | null,"daily_summary_time"?: string,"full_name"?: string | null,"id"?: string,"notifications_enabled"?: boolean,"timezone"?: string
                  }
                  Relationships: [
                    
                  ]
                },"push_subscriptions": {
                  Row: {
                    "created_at": string,"endpoint": string | null,"failure_count": number,"id": string,"last_used_at": string | null,"subscription": NonNullable<Json>,"user_agent": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"endpoint"?: never,"failure_count"?: number,"id"?: string,"last_used_at"?: string | null,"subscription": NonNullable<Json>,"user_agent"?: string | null,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"endpoint"?: never,"failure_count"?: number,"id"?: string,"last_used_at"?: string | null,"subscription"?: NonNullable<Json>,"user_agent"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"reminders": {
                  Row: {
                    "attempts": number,"created_at": string,"id": string,"is_active": boolean,"remind_at": string,"sent_at": string | null,"task_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"created_at"?: string,"id"?: string,"is_active"?: boolean,"remind_at": string,"sent_at"?: string | null,"task_id": string,"user_id"?: string
                  }
                  Update: {
                    "attempts"?: number,"created_at"?: string,"id"?: string,"is_active"?: boolean,"remind_at"?: string,"sent_at"?: string | null,"task_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "reminders_task_id_user_id_fkey"
      columns: ["task_id","user_id"]
isOneToOne: false
      referencedRelation: "tasks"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"subtasks": {
                  Row: {
                    "created_at": string,"id": string,"is_done": boolean,"position": number,"task_id": string,"title": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"is_done"?: boolean,"position"?: number,"task_id": string,"title": string,"user_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"is_done"?: boolean,"position"?: number,"task_id"?: string,"title"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "subtasks_task_id_user_id_fkey"
      columns: ["task_id","user_id"]
isOneToOne: false
      referencedRelation: "tasks"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"tasks": {
                  Row: {
                    "category_id": string | null,"completed_at": string | null,"created_at": string,"description": string | null,"due_at": string | null,"id": string,"next_task_id": string | null,"priority": Database["public"]['Enums']["task_priority"],"reminder_sound": string | null,"repeat_rule": string | null,"sent_by": string | null,"status": Database["public"]['Enums']["task_status"],"title": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "category_id"?: string | null,"completed_at"?: string | null,"created_at"?: string,"description"?: string | null,"due_at"?: string | null,"id"?: string,"next_task_id"?: string | null,"priority"?: Database["public"]['Enums']["task_priority"],"reminder_sound"?: string | null,"repeat_rule"?: string | null,"sent_by"?: string | null,"status"?: Database["public"]['Enums']["task_status"],"title": string,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "category_id"?: string | null,"completed_at"?: string | null,"created_at"?: string,"description"?: string | null,"due_at"?: string | null,"id"?: string,"next_task_id"?: string | null,"priority"?: Database["public"]['Enums']["task_priority"],"reminder_sound"?: string | null,"repeat_rule"?: string | null,"sent_by"?: string | null,"status"?: Database["public"]['Enums']["task_status"],"title"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tasks_category_id_user_id_fkey"
      columns: ["category_id","user_id"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "tasks_next_task_id_fkey"
      columns: ["next_task_id"]
isOneToOne: false
      referencedRelation: "tasks"
      referencedColumns: ["id"]
    }
                  ]
                },"user_badges": {
                  Row: {
                    "badge": string,"earned_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "badge": string,"earned_at"?: string,"user_id": string
                  }
                  Update: {
                    "badge"?: string,"earned_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "accept_invite":
{ Args: { "p_token": string }; Returns: {
              "friend_id": string,"friend_name": string
            }[]
                           },
"admin_stats":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"apply_notification_action":
{ Args: { "p_action": string,"p_snooze_minutes"?: number,"p_task_id": string,"p_user_id": string }; Returns: string
                           },
"are_connected":
{ Args: { "p_a": string,"p_b": string }; Returns: boolean
                           },
"award_badge":
{ Args: { "p_badge": string,"p_user": string }; Returns: undefined
                           },
"cancel_invite":
{ Args: { "p_token": string }; Returns: undefined
                           },
"claim_daily_summaries":
{ Args: { "batch_size"?: number,"p_only_user"?: string }; Returns: {
              "due_today": number,"overdue": number,"timezone": string,"today_titles": (string)[],"user_id": string
            }[]
                           },
"claim_due_reminders":
{ Args: { "batch_size"?: number }; Returns: {
              "attempts": number,"due_at": string,"notifications_enabled": boolean,"remind_at": string,"reminder_id": string,"task_id": string,"task_title": string,"timezone": string,"user_id": string
            }[]
                           },
"claim_nudge":
{ Args: { "p_task": string }; Returns: {
              "due_at": string,"notifications_enabled": boolean,"recipient_id": string,"sender_name": string,"task_title": string,"timezone": string
            }[]
                           },
"configure_reminder_cron":
{ Args: { "p_cron_secret": string,"p_functions_url": string }; Returns: undefined
                           },
"create_invite":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"disable_calendar_feed":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"display_name":
{ Args: { "p_user": string }; Returns: string
                           },
"invite_info":
{ Args: { "p_token": string }; Returns: {
              "inviter_name": string,"status": string
            }[]
                           },
"invoke_send_reminders":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"is_app_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_valid_timezone":
{ Args: { "tz": string }; Returns: boolean
                           },
"my_connections":
{ Args: Record<PropertyKey, never>; Returns: {
              "created_at": string,"friend_id": string,"muted": boolean,"name": string
            }[]
                           },
"my_points":
{ Args: Record<PropertyKey, never>; Returns: {
              "this_week": number,"today": number,"total": number
            }[]
                           },
"my_points_history":
{ Args: { "p_limit"?: number }; Returns: {
              "created_at": string,"id": string,"label": string,"points": number,"reason": string
            }[]
                           },
"my_sent_tasks":
{ Args: Record<PropertyKey, never>; Returns: {
              "created_at": string,"done": boolean,"due_at": string,"id": string,"last_nudged_at": string,"recipient_id": string,"recipient_name": string,"title": string
            }[]
                           },
"next_occurrence":
{ Args: { "p_due": string,"p_rule": string,"p_tz": string }; Returns: string
                           },
"register_push_subscription":
{ Args: { "p_subscription": Json,"p_user_agent"?: string }; Returns: string
                           },
"remove_connection":
{ Args: { "p_friend": string }; Returns: undefined
                           },
"reset_calendar_feed":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"reward_streak":
{ Args: { "p_tz": string,"p_user": string }; Returns: number
                           },
"send_task":
{ Args: { "p_description"?: string,"p_due_at"?: string,"p_priority"?: Database["public"]['Enums']["task_priority"],"p_remind_at"?: (string)[],"p_repeat_rule"?: string,"p_title": string,"p_to": string }; Returns: string
                           }
          }
          Enums: {
            "notification_status": "sent"|"failed"|"expired"|"skipped","task_priority": "low"|"medium"|"high"|"urgent","task_status": "pending"|"completed"|"archived"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            "notification_status": ["sent", "failed", "expired", "skipped"],"task_priority": ["low", "medium", "high", "urgent"],"task_status": ["pending", "completed", "archived"]
          }
        }
} as const
