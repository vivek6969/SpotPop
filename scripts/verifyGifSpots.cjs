async function verify() {
  const res = await fetch('http://localhost:3000/api/search?q=GIF+1000');
  const data = await res.json();
  console.log('Search GIF 1000:', data.spots.length, data.spots[0]?.content?.headline, data.spots[0]?.content?.imageUrl, data.spots[0]?.creatorName);

  const res1 = await fetch('http://localhost:3000/api/search?q=GIF+1');
  const data1 = await res1.json();
  console.log('Search GIF 1:', data1.spots.length, data1.spots[0]?.content?.headline, data1.spots[0]?.content?.imageUrl, data1.spots[0]?.creatorName);

  const spotsRes = await fetch('http://localhost:3000/api/spots?limit=1');
  const spotsData = await spotsRes.json();
  console.log('Live server stats totalClaims:', spotsData.stats?.totalClaims);

  for (let u = 1; u <= 5; u++) {
    const profRes = await fetch(`http://localhost:3000/api/creators/user${u}`);
    const profData = await profRes.json();
    console.log(`user${u} (${profData.user?.displayName}): totalSpots = ${profData.stats?.totalSpots}`);
  }
}

verify();
