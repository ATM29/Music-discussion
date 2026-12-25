import RoomClient from '@/components/RoomClient';

export const metadata = {
  title: 'In the room — Wanna listen to some tunes?',
};

export default function RoomPage({ params }) {
  return <RoomClient code={params.code} />;
}
