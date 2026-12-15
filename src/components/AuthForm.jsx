import { useState } from 'react';
import { supabase } from '../lib/supabase';

export default function AuthForm() {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    const handleSubmit = async (e) => {
        e.preventDefault();
        setLoading(true);
        setError('');

        const { error: signInError } = await supabase.auth.signInWithPassword({
            email: email.trim(),
            password,
        });

        if (signInError) {
            setError(signInError.message);
        }

        setLoading(false);
    };

    return (
        <div className="main-content" style={{ maxWidth: 420, marginTop: 48 }}>
            <form onSubmit={handleSubmit} className="card stack-sm">
                <h1 className="brand-title">cos-calc</h1>
                <p className="empty-state">Sign in to access your recipes</p>

                <input
                    type="email"
                    placeholder="Email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="input"
                    required
                />

                <input
                    type="password"
                    placeholder="Password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="input"
                    required
                />

                {error && <p className="profit-negative">{error}</p>}

                <button type="submit" disabled={loading} className="btn btn-primary">
                    {loading ? 'Signing in...' : 'Sign in'}
                </button>
            </form>
        </div>
    );
}