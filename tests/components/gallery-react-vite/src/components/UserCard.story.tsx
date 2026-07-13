import { UserCard } from './UserCard';

export const Default = () => <UserCard userId={1} />;

// Parametric story: receives JSON args from mount(id, { args }).
export const WithArgs = ({ args }: { args?: { userId: number } }) =>
  <UserCard userId={args?.userId ?? 1} />;
