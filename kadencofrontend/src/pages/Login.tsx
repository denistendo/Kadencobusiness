import { useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ApiError, fetchApi } from "@/lib/api";
import { toast } from "sonner";

import { Eye, EyeOff } from "lucide-react";

const Login = () => {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      const response = await fetchApi("/login/", {
        method: "POST",
        body: JSON.stringify({ username, password }),
      });

      if (response && response.token) {
        login(response.token);
        toast.success("Welcome back!");
      } else {
        toast.error("Invalid credentials.");
      }
    } catch (error) {
      console.error(error);
      if (error instanceof ApiError && error.status === 400) {
        toast.error("Invalid username or password. Use the username for an account on the production database.");
      } else if (error instanceof ApiError) {
        toast.error(`The login service returned an error (${error.status}). Please try again later.`);
      } else {
        toast.error("Unable to reach the login service. Please check your connection and try again.");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50/50">
      <Card className="w-full max-w-md mx-auto animate-fade-in shadow-lg border-primary/10">
        <CardHeader className="text-center pb-2">
          <div className="mx-auto w-16 h-16 mb-4 flex items-center justify-center shadow-sm rounded-full bg-white/50 overflow-hidden">
            <img src="/favicon.png" alt="Kadenco Logo" className="w-12 h-12 object-contain" />
          </div>
          <CardTitle className="text-2xl font-display font-bold">Kadenco Investments</CardTitle>
          <p className="text-muted-foreground text-sm mt-2">Sign in to your account</p>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleLogin} className="space-y-4 mt-4">
            <div className="space-y-2">
              <Input
                type="text"
                placeholder="Username"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                className="h-12"
              />
            </div>
            <div className="space-y-2 relative">
              <Input
                type={showPassword ? "text" : "password"}
                placeholder="Password"
                autoComplete="current-password"
                autoCapitalize="none"
                spellCheck={false}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="h-12 pr-10"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
              </button>
            </div>
            <Button type="submit" className="w-full h-12 text-md mt-2" disabled={loading}>
              {loading ? "Signing in..." : "Sign In"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
};

export default Login;
