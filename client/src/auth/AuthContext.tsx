import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import axios from "axios";

const API = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

type User = {
  id: string;
  name: string;
  email: string;
  role: string;
  isActive?: boolean;
};

type AuthContextType = {
  user: User | null;
  token: string | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (
    name: string,
    email: string,
    password: string
  ) => Promise<void>;
  logout: () => void;
};

const AuthContext = createContext<AuthContextType | undefined>(
  undefined
);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(
    localStorage.getItem("agentforge_token")
  );
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadUser() {
      const storedToken = localStorage.getItem("agentforge_token");

      if (!storedToken) {
        setLoading(false);
        return;
      }

      try {
        const response = await axios.get(`${API}/auth/me`, {
          headers: {
            Authorization: `Bearer ${storedToken}`,
          },
        });

        setUser(response.data.user);
        setToken(storedToken);
      } catch {
        localStorage.removeItem("agentforge_token");
        setUser(null);
        setToken(null);
      } finally {
        setLoading(false);
      }
    }

    loadUser();
  }, []);

  async function login(email: string, password: string) {
    const response = await axios.post(`${API}/auth/login`, {
      email,
      password,
    });

    const newToken = response.data.token;
    const newUser = response.data.user;

    localStorage.setItem("agentforge_token", newToken);

    setToken(newToken);
    setUser(newUser);
  }

  async function register(
    name: string,
    email: string,
    password: string
  ) {
    const response = await axios.post(`${API}/auth/register`, {
      name,
      email,
      password,
    });

    const newToken = response.data.token;
    const newUser = response.data.user;

    localStorage.setItem("agentforge_token", newToken);

    setToken(newToken);
    setUser(newUser);
  }

  function logout() {
    localStorage.removeItem("agentforge_token");
    setToken(null);
    setUser(null);
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        login,
        register,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error(
      "useAuth must be used inside AuthProvider"
    );
  }

  return context;
}