import RoomClient from '@/components/RoomClient';

export const metadata = {
  title: 'In the room — Listening Room',
};

export default function RoomPage({ params }) {
  return <RoomClient code={params.code} />;
}
