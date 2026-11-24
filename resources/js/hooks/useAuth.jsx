import React, { useState, useEffect, createContext, useContext } from 'react';
import { useNavigate } from 'react-router-dom';

// Create a context to hold authentication data
const AuthContext = createContext(null);

const getInitialUser = () => {
    try {
        const storedUser = localStorage.getItem('authUser');
        if (!storedUser || storedUser === 'undefined' || storedUser === 'null') return null;
        return JSON.parse(storedUser);
    } catch (e) {
        console.warn("Invalid authUser in localStorage, clearing:", e);
        try { localStorage.removeItem('authUser'); } catch {}
        return null;
    }
};

const getInitialToken = () => {
    try {
        const storedToken = localStorage.getItem('authToken');
        if (!storedToken || storedToken === 'undefined' || storedToken === 'null') return null;
        return storedToken;
    } catch (e) {
        try { localStorage.removeItem('authToken'); } catch {}
        return null;
    }
};

// Create a provider component that will wrap your application
export const AuthProvider = ({ children }) => {
    const [user, setUser] = useState(getInitialUser);
    const [token, setToken] = useState(getInitialToken);
    const [loading, setLoading] = useState(false);
    const navigate = useNavigate();

    useEffect(() => {
        // If either token or user is missing, ensure clean unauthenticated state
        if (!token || !user) {
            try {
                localStorage.removeItem('authToken');
                localStorage.removeItem('authUser');
            } catch {}
            if (token) setToken(null);
            if (user) setUser(null);
        }
    }, [token, user]);

    const login = (authData) => {
        try {
            localStorage.setItem('authToken', authData.token);
            localStorage.setItem('authUser', JSON.stringify(authData.user));
        } catch (e) {
            console.error("Failed to save auth to localStorage:", e);
        }
        setToken(authData.token);
        setUser(authData.user);

        // Navigate to dashboard or repairs based on role
        if (authData.user?.role === 'technician') {
            navigate('/repairs');
        } else {
            navigate('/dashboard');
        }
    };

    // The logout function
    const logout = async () => {
        try {
            localStorage.removeItem('authToken');
            localStorage.removeItem('authUser');
        } catch {}
        setToken(null);
        setUser(null);
        navigate('/login');
    };

    const value = {
        user,
        token,
        loading,
        login,
        logout,
    };

    return (
        <AuthContext.Provider value={value}>
            {children}
        </AuthContext.Provider>
    );
};

export const useAuth = () => {
    return useContext(AuthContext);
};
