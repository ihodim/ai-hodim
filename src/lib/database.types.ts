
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "checkin_rate": {
                  Row: {
                    "hits": number,"user_id": string,"window_start": string
                  }
                  ComputedFields: never
                  Insert: {
                    "hits"?: number,"user_id": string,"window_start"?: string
                  }
                  Update: {
                    "hits"?: number,"user_id"?: string,"window_start"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "checkin_rate_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"checkins": {
                  Row: {
                    "accuracy_m": number,"created_at": string,"distance_m": number,"id": string,"night_date": string,"photo_path": string,"user_id": string,"venue_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accuracy_m": number,"created_at"?: string,"distance_m": number,"id"?: string,"night_date": string,"photo_path": string,"user_id": string,"venue_id": string
                  }
                  Update: {
                    "accuracy_m"?: number,"created_at"?: string,"distance_m"?: number,"id"?: string,"night_date"?: string,"photo_path"?: string,"user_id"?: string,"venue_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "checkins_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "checkins_venue_id_fkey"
      columns: ["venue_id"]
isOneToOne: false
      referencedRelation: "venues"
      referencedColumns: ["id"]
    }
                  ]
                },"events": {
                  Row: {
                    "created_at": string,"created_by": string | null,"id": string,"performer": string,"promo": string | null,"starts_at": string,"venue_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"performer": string,"promo"?: string | null,"starts_at": string,"venue_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"performer"?: string,"promo"?: string | null,"starts_at"?: string,"venue_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "events_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "events_venue_id_fkey"
      columns: ["venue_id"]
isOneToOne: false
      referencedRelation: "venues"
      referencedColumns: ["id"]
    }
                  ]
                },"friendships": {
                  Row: {
                    "addressee_id": string,"created_at": string,"mutual_block": boolean,"requester_id": string,"status": Database["public"]['Enums']["friendship_status"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "addressee_id": string,"created_at"?: string,"mutual_block"?: boolean,"requester_id": string,"status": Database["public"]['Enums']["friendship_status"],"updated_at"?: string
                  }
                  Update: {
                    "addressee_id"?: string,"created_at"?: string,"mutual_block"?: boolean,"requester_id"?: string,"status"?: Database["public"]['Enums']["friendship_status"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "friendships_addressee_id_fkey"
      columns: ["addressee_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "friendships_requester_id_fkey"
      columns: ["requester_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"plan_hidden_from": {
                  Row: {
                    "plan_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "plan_id": string,"user_id": string
                  }
                  Update: {
                    "plan_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "plan_hidden_from_plan_id_fkey"
      columns: ["plan_id"]
isOneToOne: false
      referencedRelation: "plans"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "plan_hidden_from_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"plan_rsvps": {
                  Row: {
                    "plan_id": string,"status": Database["public"]['Enums']["rsvp_status"],"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "plan_id": string,"status": Database["public"]['Enums']["rsvp_status"],"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "plan_id"?: string,"status"?: Database["public"]['Enums']["rsvp_status"],"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "plan_rsvps_plan_id_fkey"
      columns: ["plan_id"]
isOneToOne: false
      referencedRelation: "plans"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "plan_rsvps_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"plan_tags": {
                  Row: {
                    "created_at": string,"plan_id": string,"status": Database["public"]['Enums']["tag_status"],"tagged_by": string,"tagged_user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"plan_id": string,"status"?: Database["public"]['Enums']["tag_status"],"tagged_by": string,"tagged_user_id": string
                  }
                  Update: {
                    "created_at"?: string,"plan_id"?: string,"status"?: Database["public"]['Enums']["tag_status"],"tagged_by"?: string,"tagged_user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "plan_tags_plan_id_fkey"
      columns: ["plan_id"]
isOneToOne: false
      referencedRelation: "plans"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "plan_tags_tagged_by_fkey"
      columns: ["tagged_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "plan_tags_tagged_user_id_fkey"
      columns: ["tagged_user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"plans": {
                  Row: {
                    "created_at": string,"creator_id": string,"event_id": string | null,"id": string,"starts_at": string,"venue_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"creator_id"?: string,"event_id"?: string | null,"id"?: string,"starts_at": string,"venue_id": string
                  }
                  Update: {
                    "created_at"?: string,"creator_id"?: string,"event_id"?: string | null,"id"?: string,"starts_at"?: string,"venue_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "plans_creator_id_fkey"
      columns: ["creator_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "plans_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "plans_venue_id_fkey"
      columns: ["venue_id"]
isOneToOne: false
      referencedRelation: "venues"
      referencedColumns: ["id"]
    }
                  ]
                },"profile_private": {
                  Row: {
                    "date_of_birth": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "date_of_birth": string,"user_id": string
                  }
                  Update: {
                    "date_of_birth"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "profile_private_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "created_at": string,"id": string,"is_admin": boolean,"stats_visibility": Database["public"]['Enums']["stats_visibility"],"username": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id": string,"is_admin"?: boolean,"stats_visibility"?: Database["public"]['Enums']["stats_visibility"],"username": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"is_admin"?: boolean,"stats_visibility"?: Database["public"]['Enums']["stats_visibility"],"username"?: string
                  }
                  Relationships: [
                    
                  ]
                },"venues": {
                  Row: {
                    "address": string,"checkin_radius_m": number,"checkin_window_end": string,"checkin_window_start": string,"created_at": string,"created_by": string | null,"id": string,"lat": number,"lng": number,"name": string,"phone": string
                  }
                  ComputedFields: never
                  Insert: {
                    "address": string,"checkin_radius_m"?: number,"checkin_window_end"?: string,"checkin_window_start"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"lat": number,"lng": number,"name": string,"phone": string
                  }
                  Update: {
                    "address"?: string,"checkin_radius_m"?: number,"checkin_window_end"?: string,"checkin_window_start"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"lat"?: number,"lng"?: number,"name"?: string,"phone"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "venues_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "accept_request":
{ Args: { "p_requester": string }; Returns: undefined
                           },
"are_friends":
{ Args: { "a": string,"b": string }; Returns: boolean
                           },
"block_user":
{ Args: { "p_target": string }; Returns: undefined
                           },
"can_see_plan":
{ Args: { "p_plan_id": string }; Returns: boolean
                           },
"can_see_tag":
{ Args: { "p_plan_id": string,"p_user": string }; Returns: boolean
                           },
"cancel_request":
{ Args: { "p_addressee": string }; Returns: undefined
                           },
"checkin_night":
{ Args: { "p_ts": string,"p_venue_id": string }; Returns: string
                           },
"checkin_rate_ok":
{ Args: { "p_user_id": string }; Returns: boolean
                           },
"create_signup_rows":
{ Args: { "p_dob": string,"p_user_id": string,"p_username": string }; Returns: undefined
                           },
"decline_request":
{ Args: { "p_requester": string }; Returns: undefined
                           },
"find_user_by_username":
{ Args: { "p_username": string }; Returns: {
              "id": string,"username": string
            }[]
                           },
"is_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_member":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"list_blocked":
{ Args: Record<PropertyKey, never>; Returns: {
              "id": string,"username": string
            }[]
                           },
"lock_friendship_pair":
{ Args: { "a": string,"b": string }; Returns: undefined
                           },
"plan_rsvp_counts":
{ Args: { "p_plan_id": string }; Returns: {
              "going_count": number,"maybe_count": number,"out_count": number
            }[]
                           },
"save_plan":
{ Args: { "p_event_id": string,"p_hidden": (string)[],"p_id": string,"p_starts_at": string,"p_tagged": (string)[],"p_venue_id": string }; Returns: string
                           },
"send_friend_request":
{ Args: { "p_addressee": string }; Returns: undefined
                           },
"unblock_user":
{ Args: { "p_target": string }; Returns: undefined
                           },
"unfriend":
{ Args: { "p_friend": string }; Returns: undefined
                           }
          }
          Enums: {
            "friendship_status": "pending"|"accepted"|"blocked","rsvp_status": "going"|"maybe"|"out","stats_visibility": "friends"|"hidden","tag_status": "pending"|"accepted"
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
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "friendship_status": ["pending", "accepted", "blocked"],"rsvp_status": ["going", "maybe", "out"],"stats_visibility": ["friends", "hidden"],"tag_status": ["pending", "accepted"]
          }
        }
} as const
