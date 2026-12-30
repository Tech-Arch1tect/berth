import toast, { Toaster, type ToastOptions } from 'react-hot-toast';

const options = (background: string): ToastOptions => ({
  duration: 4000,
  position: 'top-right',
  style: {
    background,
    color: '#ffffff',
    borderRadius: '0.5rem',
    padding: '12px 16px',
    fontSize: '14px',
    fontWeight: '500',
    boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -2px rgba(0, 0, 0, 0.05)',
    border: 'none',
  },
  iconTheme: { primary: '#ffffff', secondary: background },
});

export const showToast = {
  success: (message: string) => toast.success(message, options('#10b981')),
  error: (message: string) => toast.error(message, options('#ef4444')),
  info: (message: string) => toast(message, options('#3b82f6')),
};

export { Toaster };
