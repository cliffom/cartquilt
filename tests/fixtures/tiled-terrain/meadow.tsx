<tileset name="Weighted Meadow" tilewidth="8" tileheight="8" tilecount="7" columns="7">
  <image source="meadow.png" />
  <tile id="0" probability="10" />
  <tile id="1" probability="6" />
  <tile id="2" probability="3" />
  <tile id="4" probability="0" />
  <tile id="5" probability="0.25" />
  <wangsets>
    <wangset name="Meadow" type="corner" tile="0">
      <wangcolor name="Grass" color="#709048" tile="0" probability="2" />
      <wangcolor name="Manual only" color="#e45fa9" tile="6" probability="0" />
      <wangcolor name="Unused" color="#8da64d" tile="-1" />
      <wangtile tileid="0" wangid="0,1,0,1,0,1,0,1" />
      <wangtile tileid="1" wangid="0,1,0,1,0,1,0,1" />
      <wangtile tileid="2" wangid="0,1,0,1,0,1,0,1" />
      <wangtile tileid="3" wangid="0,1,0,1,0,1,0,1" />
      <wangtile tileid="4" wangid="0,1,0,1,0,1,0,1" />
      <wangtile tileid="6" wangid="0,2,0,2,0,2,0,2" />
    </wangset>
  </wangsets>
</tileset>
