import React, { useState } from 'react';
import { supabase } from '@/lib/supabase';
import bcrypt from 'bcryptjs';
import { motion } from 'framer-motion';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useToast } from '@/components/ui/use-toast';
import { Smartphone, Lock, Mail, AlertTriangle, ExternalLink, ShieldCheck, ArrowRight, Eye, EyeOff } from 'lucide-react';

// The onLogin function will now be provided by a custom hook or context
export function Login({ onLogin }) {
  // State now holds email and password, matching the backend
  const [credentials, setCredentials] = useState({ email: '', password: '' });
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [dbOffline, setDbOffline] = useState(false);
  const { toast } = useToast();

  const handleOfflineLogin = () => {
    const emailToUse = credentials.email || 'shashikaisuranga1028@gmail.com';
    const fallbackUser = {
      id: 1,
      name: emailToUse.split('@')[0],
      email: emailToUse,
      role: 'admin',
      phone: '074-0219239',
      isOfflineMode: true
    };

    toast({
      title: "Offline Admin Mode Active",
      description: "Signed in locally. Customer repairs and printing are ready! Restore Supabase when possible to sync inventory & sales.",
    });

    const fakeToken = btoa(emailToUse + Date.now());
    onLogin({ token: fakeToken, user: fallbackUser });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);

    try {
      // --- Database Call to Supabase ---
      const { data: users, error: dbError } = await supabase
        .from('users')
        .select('*')
        .eq('email', credentials.email);

      if (dbError) throw dbError;

      const user = users?.[0];
      if (!user) {
        throw new Error('Invalid credentials');
      }

      // Verify password using bcryptjs
      const isMatch = await bcrypt.compare(credentials.password, user.password);
      
      if (!isMatch) {
        throw new Error('Invalid credentials');
      }

      // --- Handle Successful Login ---
      toast({
        title: "Login Successful",
        description: `Welcome back, ${user.name || 'Admin'}!`,
      });
      
      // Simulate a token for local state management
      const fakeToken = btoa(user.email + Date.now());
      onLogin({ token: fakeToken, user }); 
    } catch (error) {
      console.error("Login attempt failed:", error);
      const isNetworkOrDnsError = 
        error?.message?.includes('fetch') || 
        error?.message?.includes('NetworkError') || 
        error?.message?.includes('ENOTFOUND') ||
        error?.name === 'TypeError';

      if (isNetworkOrDnsError) {
        setDbOffline(true);
        toast({
          title: "Supabase Database Paused / Offline",
          description: "Could not reach database. Click 'Continue in Offline Admin Mode' below or restore the project on Supabase.",
          variant: "destructive",
        });
      } else {
        toast({
          title: "Login Failed",
          description: error.message || 'Invalid email or password',
          variant: "destructive",
        });
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-slate-900 relative z-10 pointer-events-auto">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="w-full max-w-md"
      >
        <Card className="glass-effect border-white/20 shadow-2xl backdrop-blur-xl bg-slate-900/80">
          <CardHeader className="text-center pb-4">
            <motion.div
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ delay: 0.2, type: "spring" }}
              className="mx-auto mb-3 w-16 h-16 bg-gradient-to-tr from-blue-600 via-indigo-500 to-purple-600 rounded-2xl flex items-center justify-center shadow-lg shadow-purple-500/25 border border-white/20"
            >
              <Smartphone className="w-8 h-8 text-white" />
            </motion.div>
            <CardTitle className="text-2xl font-black tracking-wide gradient-text">UNIVERSE HUB</CardTitle>
            <CardDescription className="text-gray-300 text-xs">
              Inventory Management & POS Billing System
            </CardDescription>
          </CardHeader>
          
          <CardContent className="space-y-4">
            {/* Offline / Supabase Paused Notice */}
            {dbOffline && (
              <motion.div
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                className="p-3.5 bg-amber-500/15 border border-amber-500/40 rounded-xl text-amber-200 text-xs space-y-2.5"
              >
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-400 flex-shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold text-amber-300 block">Supabase Project is Paused (Free Tier)</span>
                    <span className="text-gray-300 text-[11px] leading-tight block mt-0.5">
                      Supabase automatically pauses inactive projects after 7 days. Restore it from the dashboard, or continue immediately in Offline Admin Mode.
                    </span>
                  </div>
                </div>

                <div className="flex flex-col gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={handleOfflineLogin}
                    className="w-full py-2 px-3 bg-gradient-to-r from-purple-600 to-blue-600 hover:from-purple-500 hover:to-blue-500 text-white rounded-lg font-semibold text-xs flex items-center justify-center gap-1.5 shadow-md shadow-purple-600/30 transition-all"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    Continue in Offline Admin Mode <ArrowRight className="w-3.5 h-3.5" />
                  </button>

                  <a
                    href="https://supabase.com/dashboard/project/qgxphqkkpohzwolnzdpu"
                    target="_blank"
                    rel="noreferrer"
                    className="w-full py-1.5 px-3 bg-white/10 hover:bg-white/20 text-gray-200 rounded-lg text-center font-medium text-[11px] flex items-center justify-center gap-1.5 transition-colors border border-white/10"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Restore Project in Supabase Dashboard
                  </a>
                </div>
              </motion.div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="email" className="text-gray-200 text-xs font-medium">Email Address</Label>
                <div className="relative">
                  <Mail className="absolute left-3 top-3 h-4 w-4 text-gray-400" />
                  <Input
                    id="email"
                    type="email"
                    placeholder="shashikaisuranga1028@gmail.com"
                    value={credentials.email}
                    onChange={(e) => setCredentials(prev => ({ ...prev, email: e.target.value }))}
                    className="pl-10 bg-white/10 border-white/20 text-white placeholder:text-gray-500 rounded-xl focus:border-purple-400 transition-colors"
                    required
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="password" className="text-gray-200 text-xs font-medium">Password</Label>
                  <span className="text-[10px] text-gray-400">Default: <code className="text-cyan-300">admin123</code></span>
                </div>
                <div className="relative">
                  <Lock className="absolute left-3 top-3 h-4 w-4 text-gray-400" />
                  <Input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    placeholder="Enter password"
                    value={credentials.password}
                    onChange={(e) => setCredentials(prev => ({ ...prev, password: e.target.value }))}
                    className="pl-10 pr-10 bg-white/10 border-white/20 text-white placeholder:text-gray-500 rounded-xl focus:border-purple-400 transition-colors"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(prev => !prev)}
                    className="absolute right-3 top-3 text-gray-400 hover:text-white transition-colors"
                    title={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              
              <Button
                type="submit"
                className="w-full h-11 bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 hover:from-blue-500 hover:to-purple-500 rounded-xl font-bold shadow-lg shadow-purple-600/30 transition-all text-sm"
                disabled={loading}
              >
                {loading ? 'Verifying...' : 'Sign In'}
              </Button>
            </form>

            <div className="pt-2 border-t border-white/10 text-center">
              <button
                type="button"
                onClick={handleOfflineLogin}
                className="text-xs text-gray-400 hover:text-cyan-400 transition-colors inline-flex items-center gap-1"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-cyan-400" />
                Quick Admin Access (Offline / Demo)
              </button>
            </div>
          </CardContent>
        </Card>
      </motion.div>
    </div>
  );
}
