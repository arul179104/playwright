import { useEffect, useState } from 'react';

export const UserCard = ({ userId }: { userId: number }) => {
  const [name, setName] = useState('');
  useEffect(() => {
    let cancelled = false;
    void fetch(`/api/user/${userId}`)
        .then(response => response.json())
        .then(user => {
          if (!cancelled)
            setName(user.name);
        });
    return () => {
      cancelled = true;
    };
  }, [userId]);
  return <div className="user-card">{name ? `Name: ${name}` : 'Loading...'}</div>;
};
