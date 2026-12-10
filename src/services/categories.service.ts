import { getSupabase } from '@/lib/supabase'
import type { Category } from '@/types/task'
import { isDuplicateId } from './tasks.service'

export const categoriesService = {
  async list(): Promise<Category[]> {
    const { data, error } = await getSupabase()
      .from('categories')
      .select('*')
      .order('name', { ascending: true })
    if (error) throw error
    return data
  },

  /**
   * Create with a client-made id (so tasks can refer to it before it syncs).
   * A repeat of an earlier attempt that already succeeded counts as done.
   */
  async create(id: string, name: string): Promise<void> {
    const { error } = await getSupabase().from('categories').insert({ id, name: name.trim() })
    if (error && !isDuplicateId(error)) throw error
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
