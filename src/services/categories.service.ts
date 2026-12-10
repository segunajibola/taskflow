import { getSupabase } from '@/lib/supabase'
import type { Category } from '@/types/task'

export const categoriesService = {
  async list(): Promise<Category[]> {
    const { data, error } = await getSupabase()
      .from('categories')
      .select('*')
      .order('name', { ascending: true })
    if (error) throw error
    return data
  },

  async create(name: string): Promise<Category> {
    const { data, error } = await getSupabase()
      .from('categories')
      .insert({ name: name.trim() })
      .select('*')
      .single()
    if (error) throw error
    return data
  },

  async rename(id: string, name: string): Promise<void> {
    const { error } = await getSupabase().from('categories').update({ name: name.trim() }).eq('id', id)
    if (error) throw error
  },

  /** Tasks in the category keep existing; they just become uncategorised. */
  async remove(id: string): Promise<void> {
    const { error } = await getSupabase().from('categories').delete().eq('id', id)
    if (error) throw error
  },
}
