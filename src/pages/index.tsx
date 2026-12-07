export async function getServerSideProps() {
  return {
    redirect: {
      destination: "/wash-entries",
      permanent: false,
    },
  };
}

export default function HomePage() {
  return null;
}
