import { useEffect, useCallback } from 'react';
import { useToast } from '@/components/ui/use-toast';

// This hook encapsulates all interaction with the QZ Tray desktop application.
export function useQZ() {
    const { toast } = useToast();

    // Attempt to connect to the QZ Tray desktop app via WebSocket.
    const connect = useCallback(async (silent = false) => {
        if (typeof qz === 'undefined') {
            const msg = "QZ Tray JS library is not loaded. Please check the script tag in your index.html file.";
            console.error(msg);
            if (!silent) {
                toast({ title: "QZ Tray Error", description: msg, variant: "destructive" });
            }
            return false;
        }
        if (qz.websocket.isActive()) {
            return true;
        }
        try {
            await qz.websocket.connect();
            return qz.websocket.isActive();
        } catch (err) {
            if (err.message && (err.message.includes("Waiting for previous disconnect") || err.message.includes("Connection attempt cancelled"))) {
                return qz.websocket.isActive();
            }
            console.error("QZ Tray Connection Error:", err);
            return false;
        }
    }, [toast]);

    useEffect(() => {
        connect(true);
    }, [connect]);

    const print = useCallback(async (config, data) => {
        if (typeof qz === 'undefined') {
            throw new Error("QZ Tray library is not loaded.");
        }
        if (!qz.websocket.isActive()) {
            const connected = await connect(true);
            if (!connected) {
                throw new Error("Not connected to QZ Tray. Ensure QZ Tray is running.");
            }
        }
        try {
            await qz.print(config, data);
            toast({ title: "Success", description: "Print job sent to printer." });
        } catch (err) {
            console.error("Printing error:", err);
            throw err;
        }
    }, [toast, connect]);

    return { 
        get isConnected() { return typeof qz !== 'undefined' && qz.websocket.isActive(); }, 
        connect, 
        print 
    };
}
