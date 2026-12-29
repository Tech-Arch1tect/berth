import toast, { Toaster } from 'react-hot-toast';

export const showToast = {
  success: (message: string) =>
    toast.success(message, {
      duration: 4000,
      position: 'top-right',
      style: {
        background: '#10b981',
        color: '#ffffff',
        borderRadius: '0.5rem',
        padding: '12px 16px',
        fontSize: '14px',
        fontWeight: '500',
        boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -2px rgba(0, 0, 0, 0.05)',
        border: 'none',
      },
      iconTheme: {
        primary: '#ffffff',
        secondary: '#10b981',
      },
    }),

  error: (message: string) =>
    toast.error(message, {
      duration: 4000,
      position: 'top-right',
      style: {
        background: '#ef4444',
        color: '#ffffff',
        borderRadius: '0.5rem',
        padding: '12px 16px',
        fontSize: '14px',
        fontWeight: '500',
        boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -2px rgba(0, 0, 0, 0.05)',
        border: 'none',
      },
      iconTheme: {
        primary: '#ffffff',
        secondary: '#ef4444',
      },
    }),

  info: (message: string) =>
    toast(message, {
      duration: 4000,
      position: 'top-right',
      icon: 'ℹ️',
      style: {
        background: '#3b82f6',
        color: '#ffffff',
        borderRadius: '0.5rem',
        padding: '12px 16px',
        fontSize: '14px',
        fontWeight: '500',
        boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -2px rgba(0, 0, 0, 0.05)',
        border: 'none',
      },
    }),

  operation: {
    starting: (message: string) =>
      toast(message, {
        duration: 4000,
        position: 'top-right',
        icon: '🚀',
        style: {
          background: '#8b5cf6',
          color: '#ffffff',
          borderRadius: '0.5rem',
          padding: '12px 16px',
          fontSize: '14px',
          fontWeight: '500',
          boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -2px rgba(0, 0, 0, 0.05)',
          border: 'none',
        },
      }),

    completed: (message: string) =>
      toast.success(message, {
        duration: 4000,
        position: 'top-right',
        icon: '✅',
        style: {
          background: '#059669',
          color: '#ffffff',
          borderRadius: '0.5rem',
          padding: '12px 16px',
          fontSize: '14px',
          fontWeight: '500',
          boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -2px rgba(0, 0, 0, 0.05)',
          border: 'none',
        },
      }),
  },
};

export { Toaster };
