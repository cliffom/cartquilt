<tileset name="Roads" tilewidth="16" tileheight="16" tilecount="7" columns="7">
  <image source="roads.png" />
  <tile id="0" probability="0" />
  <tile id="5" probability="100" />
  <wangsets>
    <wangset name="Connections" type="edge" tile="-1">
      <wangcolor name="Road" color="#e3aa68" tile="-1" probability="1" />
      <wangtile tileid="0" wangid="0,0,1,0,0,0,0,0" />
      <wangtile tileid="1" wangid="0,0,0,0,0,0,1,0" />
      <wangtile tileid="2" wangid="0,0,1,0,0,0,0,0" />
      <wangtile tileid="3" wangid="0,0,1,0,0,0,1,0" />
      <wangtile tileid="4" wangid="0,0,0,0,0,0,0,0" />
      <wangtile tileid="5" wangid="0,0,1,0,0,0,0,0" />
    </wangset>
  </wangsets>
</tileset>
