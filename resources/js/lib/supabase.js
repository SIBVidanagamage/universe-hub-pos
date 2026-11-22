import { createClient } from '@supabase/supabase-js';

const savedUrl = typeof window !== 'undefined' ? localStorage.getItem('POS_SUPABASE_URL') : null;
const savedKey = typeof window !== 'undefined' ? localStorage.getItem('POS_SUPABASE_KEY') : null;

const supabaseUrl = savedUrl || import.meta.env.VITE_SUPABASE_URL || 'https://qgxphqkkpohzwolnzdpu.supabase.co';
const supabaseKey = savedKey || import.meta.env.VITE_SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFneHBocWtrcG9oendvbG56ZHB1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODU5MTA4NDEsImV4cCI6MjEwMTQ4Njg0MX0.sXUFXWr77YUcUQ0zkRZe2e9j3rkPHMfmhSjVcQX3AJE';

export const supabase = createClient(supabaseUrl, supabaseKey);

// Website Storefront Supabase client for live customer repair tracking on universehub.store
export const webSupabase = createClient(
  'https://mukctesllfgdgvkttjkb.supabase.co',
  'sb_publishable_f20oiNxVRdSdz7FhICoWlg_8PEoqOVS'
);
