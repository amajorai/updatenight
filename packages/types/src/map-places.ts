/**
 * The places a builder can pick for the world map: every country and its big
 * cities and capital. A person is only ever shown at one of these points, so
 * the map never holds an exact location.
 *
 * Names and points come from Natural Earth v5.1.2 (naturalearthdata.com),
 * which is in the public domain. Points are rounded to a tenth of a degree.
 *
 * The list is about 20 kB, so it is not in the package's main entry: import
 * it as "@updatenight/types/map-places", and load it lazily in the browser.
 */

export interface MapPlace {
	/** The country's name, the same as `name` for a whole country. */
	country: string;
	/** "jp" for a country, "jp-osaka" for a city. */
	id: string;
	lat: number;
	lng: number;
	name: string;
}

export interface MapCountry extends MapPlace {
	cities: MapPlace[];
}

export interface WorldMapPerson {
	handle: string;
	name: string;
}

export interface WorldMapPlace extends MapPlace {
	/** Everyone at the place, also those over the limit of `people`. */
	count: number;
	people: WorldMapPerson[];
}

/** What GET /api/community/map answers. */
export interface WorldMapResult {
	places: WorldMapPlace[];
	total: number;
}

/** code|country|lat|lng|city lat lng;city lat lng */
const ROWS = `
af|Afghanistan|34.2|66.5|Herat 34.3 62.2;Kabul 34.5 69.2;Kandahar 31.6 65.7;Mazar-i-Sharif 36.7 67.1
ax|Åland|60.2|19.9|
al|Albania|40.7|20.1|Tirana 41.3 19.8
dz|Algeria|27.4|2.8|Algiers 36.8 3;Annaba 36.9 7.8;Constantine 36.4 6.6;Oran 35.7 -0.6
as|American Samoa|-14.3|-170.7|
ad|Andorra|42.5|1.5|
ao|Angola|-12.2|18|Huambo -12.7 15.8;Luanda -8.8 13.2
ai|Anguilla|18.2|-63|
ag|Antigua and Barbuda|17.4|-61.8|Saint John's 17.1 -61.9
ar|Argentina|-33.5|-64.2|Buenos Aires -34.6 -58.4;Córdoba -31.4 -64.2;Mar del Plata -38 -57.6;Mendoza -32.9 -68.8;Posadas -27.4 -55.9;Rosario -32.9 -60.7;Salta -24.8 -65.4;San Juan -31.6 -68.5;Santa Fe -31.6 -60.7;Tucumán -26.8 -65.2
am|Armenia|40.5|44.8|Yerevan 40.2 44.5
aw|Aruba|12.5|-70|
au|Australia|-24.1|134|Adelaide -34.9 138.6;Brisbane -27.5 153;Canberra -35.3 149.1;Gold Coast -28.1 153.4;Melbourne -37.8 145;Newcastle -32.8 151.8;Perth -32 115.8;Sydney -33.9 151.2
at|Austria|47.5|14.1|Vienna 48.2 16.4
az|Azerbaijan|40.4|47.2|Baku 40.4 49.9
bs|Bahamas|26.4|-77.1|Nassau 25.1 -77.4
bh|Bahrain|26.1|50.6|Manama 26.2 50.6
bd|Bangladesh|24.2|89.7|Chattogram 22.3 91.8;Dhaka 23.7 90.4;Khulna 22.8 89.6;Rajshahi 24.4 88.6
bb|Barbados|13.2|-59.6|Bridgetown 13.1 -59.6
by|Belarus|53.8|28.4|Brest 52.1 23.7;Minsk 53.9 27.6
be|Belgium|50.8|4.8|Brussels 50.8 4.3
bz|Belize|17.2|-88.7|Belmopan 17.3 -88.8
bj|Benin|10.3|2.4|Cotonou 6.4 2.5;Porto-Novo 6.5 2.6
bm|Bermuda|32.3|-64.8|
bt|Bhutan|27.5|90|Thimphu 27.5 89.6
bo|Bolivia|-16.7|-64.6|La Paz -16.5 -68.2;Santa Cruz -17.8 -63.2;Sucre -19 -65.3
ba|Bosnia and Herzegovina|44.1|18.1|Sarajevo 43.9 18.4
bw|Botswana|-22.1|24.2|Gaborone -24.6 25.9
br|Brazil|-12.1|-49.6|Belém -1.4 -48.5;Belo Horizonte -19.9 -43.9;Brasília -15.8 -47.9;Campinas -22.9 -47.1;Campo Grande -20.4 -54.6;Caxias do Sul -29.2 -51.2;Cuiabá -15.6 -56.1;Curitiba -25.4 -49.3;Feira de Santana -12.3 -39;Florianópolis -27.6 -48.5;Fortaleza -3.7 -38.6;Goiânia -16.7 -49.3;Macapá 0 -51.1;Maceió -9.6 -35.7;Manaus -3.1 -60;Montes Claros -16.7 -43.9;Natal -5.8 -35.2;Pelotas -31.8 -52.3;Porto Alegre -30 -51.2;Porto Velho -8.8 -63.9;Recife -8.1 -34.9;Ribeirão Preto -21.2 -47.8;Rio de Janeiro -22.9 -43.2;Salvador -13 -38.5;São Luís -2.5 -44.3;São Paulo -23.6 -46.6;Sorocaba -23.5 -47.5;Teresina -5.1 -42.8;Uberlândia -18.9 -48.3;Vila Velha -20.4 -40.3;Vitória da Conquista -14.9 -40.8
vg|British Virgin Islands|18.4|-64.6|
bn|Brunei|4.4|114.6|Bandar Seri Begawan 4.9 114.9
bg|Bulgaria|42.5|25.2|Sofia 42.7 23.3
bf|Burkina Faso|12.7|-1.4|Bobo Dioulasso 11.2 -4.3;Ouagadougou 12.4 -1.5
bi|Burundi|-3.3|29.9|Bujumbura -3.4 29.4
kh|Cambodia|12.6|104.5|Phnom Penh 11.6 104.9
cm|Cameroon|4.6|12.5|Bamenda 6 10.2;Douala 4.1 9.7;Garoua 9.3 13.4;Maroua 10.6 14.3;Yaoundé 3.9 11.5
ca|Canada|60.3|-101.9|Calgary 51.1 -114.1;Edmonton 53.6 -113.5;Halifax 44.7 -63.6;Montréal 45.5 -73.6;Ottawa 45.4 -75.7;Québec 46.8 -71.2;Toronto 43.7 -79.4;Vancouver 49.3 -123.1;Winnipeg 49.9 -97.2
cv|Cape Verde|15.1|-23.6|Praia 14.9 -23.5
ky|Cayman Islands|19.3|-81.2|
cf|Central African Republic|7|20.9|Bangui 4.4 18.6
td|Chad|15.1|18.6|N'Djamena 12.1 15
cl|Chile|-38.2|-72.3|Antofagasta -23.6 -70.4;Concepción -36.8 -73.1;Santiago -33.4 -70.7;Valparaíso -33 -71.6
cn|China|32.5|106.3|Ankang 32.7 109;Anshan 41.1 122.9;Baoshan 25.1 99.2;Baotou 40.7 109.8;Beijing 39.9 116.4;Changchun 43.9 125.3;Changsha 28.2 113;Chengdu 30.7 104.1;Chifeng 42.3 118.9;Chongqing 29.6 106.6;Dalian 38.9 121.6;Daqing 46.6 125;Dongguan 23.1 113.7;Fuzhou 26.1 119.3;Guangzhou 23.1 113.3;Guilin 25.3 110.3;Guiyang 26.6 106.7;Hami 42.8 93.5;Handan 36.6 114.5;Hangzhou 30.3 120.2;Harbin 45.8 126.6;Hefei 31.9 117.3;Hengyang 26.9 112.6;Hohhot 40.8 111.7;Hotan 37.1 79.9;Huai'an 33.6 119;Huainan 32.6 117;Huludao 40.8 120.8;Jiamusi 46.8 130.3;Jilin 43.9 126.5;Jinan 36.7 117;Jixi 45.3 131;Kashgar 39.5 76;Kunming 25.1 102.7;Lanzhou 36.1 103.8;Linyi 35.1 118.3;Liupanshui 26.6 104.8;Mianyang 31.5 104.8;Nanchang 28.7 115.9;Nanchong 30.8 106.1;Nanjing 32.1 118.8;Nanning 22.8 108.3;Nanyang 33 112.5;Neijiang 29.6 105;Ningbo 29.9 121.5;Pingxiang 27.6 113.8;Qingdao 36.1 120.3;Qiqihar 47.3 124;Quanzhou 24.9 118.6;Shache 38.4 77.3;Shanghai 31.2 121.4;Shantou 23.4 116.7;Shaoguan 24.8 113.6;Shenyang 41.8 123.4;Shenzhen 22.6 114.1;Shijiazhuang 38.1 114.5;Suzhou 33.6 117;Taiyuan 37.9 112.5;Tianjin 39.1 117.2;Tianshui 34.6 105.9;Tongliao 43.6 122.3;Ürümqi 43.8 87.6;Wenzhou 28 120.6;Wuhan 30.6 114.3;Wuwei 37.9 102.6;Wuxi 31.6 120.3;Wuzhou 23.5 111.3;Xi'an 34.3 108.9;Xiamen 24.5 118.1;Xichang 27.9 102.3;Xining 36.6 101.8;Xuzhou 34.3 117.2;Yantai 37.5 121.4;Yinchuan 38.5 106.3;Yining 43.9 81.4;Yueyang 29.4 113.1;Yulin 22.6 110.1;Zaozhuang 34.9 117.6;Zhanjiang 21.2 110.4;Zhengzhou 34.8 113.7;Zibo 36.8 118
co|Colombia|3.4|-73.2|Barranquilla 11 -74.8;Bogota 4.6 -74.1;Cali 3.4 -76.5;Cartagena 10.4 -75.5;Manizales 5.1 -75.5;Medellín 6.3 -75.6;Pasto 1.2 -77.3
km|Comoros|-11.7|43.3|Moroni -11.7 43.2
cg|Congo|0.1|15.9|Brazzaville -4.3 15.3;Pointe-Noire -4.8 11.9
ck|Cook Islands|-21.2|-159.8|
cr|Costa Rica|10.1|-84.1|San José 9.9 -84.1
ci|Côte d'Ivoire|7.5|-5.6|Abidjan 5.3 -4;Bouaké 7.7 -5;Yamoussoukro 6.8 -5.3
hr|Croatia|45.8|16.4|Zagreb 45.8 16
cu|Cuba|21.3|-78|Havana 23.1 -82.4;Santiago de Cuba 20 -75.8
cw|Curaçao|12.1|-68.9|
cy|Cyprus|34.9|33.1|Nicosia 35.2 33.4
cz|Czechia|49.9|15.4|Prague 50.1 14.5
dk|Denmark|56|9|København 55.7 12.6
dj|Djibouti|12|42.5|
dm|Dominica|15.5|-61.3|Roseau 15.3 -61.4
do|Dominican Republic|19.1|-70.7|Santiago 19.5 -70.7;Santo Domingo 18.5 -69.9
cd|DR Congo|-1.9|23.5|Kananga -5.9 22.4;Kikwit -5 18.9;Kinshasa -4.3 15.3;Kisangani 0.5 25.2;Kolwezi -10.7 25.5;Lubumbashi -11.7 27.5;Mbuji-Mayi -6.1 23.6
ec|Ecuador|-1.3|-78.2|Guayaquil -2.2 -79.9;Quito -0.2 -78.5
eg|Egypt|26.2|29.4|Alexandria 31.2 29.9;Aswan 24.1 32.9;Asyut 27.2 31.2;Bur Said 31.3 32.3;Cairo 30.1 31.2;El Faiyum 29.3 30.8;Luxor 25.7 32.7;Suez 30 32.5
sv|El Salvador|13.7|-88.9|San Salvador 13.7 -89.2
gq|Equatorial Guinea|2.3|9|Malabo 3.8 8.8
er|Eritrea|15.8|38.3|Asmara 15.3 38.9
ee|Estonia|58.7|25.9|Tallinn 59.4 24.7
sz|Eswatini|-26.5|31.5|Lobamba -26.5 31.2;Mbabane -26.3 31.1
et|Ethiopia|8|39.1|Addis Ababa 9 38.7
fk|Falkland Islands|-51.6|-58.7|
fo|Faroe Islands|62.2|-7.1|
fj|Fiji|-17.8|178|Suva -18.1 178.4
fi|Finland|63.3|27.3|Helsinki 60.2 24.9
fr|France|46.7|2.6|Bordeaux 44.9 -0.6;Lille 50.7 3.1;Lyon 45.8 4.8;Marseille 43.3 5.4;Montpellier 43.6 3.9;Nantes 47.2 -1.6;Paris 48.9 2.3;Rouen 49.4 1.1;Strasbourg 48.6 7.8;Toulouse 43.6 1.4
pf|French Polynesia|-17.6|-149.5|
ga|Gabon|-0.4|11.8|Libreville 0.4 9.5
gm|Gambia|13.6|-15|Banjul 13.5 -16.6
ge|Georgia|41.9|43.7|Tbilisi 41.7 44.8
de|Germany|51|9.7|Berlin 52.5 13.4;Dresden 51 13.8;Frankfurt 50.1 8.7;Hamburg 53.6 10;Munich 48.1 11.6
gh|Ghana|7.7|-1|Accra 5.6 -0.2
gr|Greece|39.5|21.7|Athens 38 23.7;Thessaloniki 40.7 22.9
gl|Greenland|74.3|-39.3|
gd|Grenada|12.1|-61.7|Saint George's 12.1 -61.7
gu|Guam|13.4|144.7|
gt|Guatemala|15|-90.5|Guatemala City 14.6 -90.5;Quetzaltenango 14.8 -91.5
gg|Guernsey|49.5|-2.6|
gn|Guinea|10.6|-10|Conakry 9.5 -13.7
gw|Guinea-Bissau|12.2|-14.5|Bissau 11.9 -15.6
gy|Guyana|5.1|-58.9|Georgetown 6.8 -58.2
ht|Haiti|19.3|-72.2|Port-au-Prince 18.5 -72.3
hn|Honduras|14.8|-86.9|Tegucigalpa 14.1 -87.2
hk|Hong Kong|22.4|114.1|
hu|Hungary|47.1|19.4|Budapest 47.5 19.1
is|Iceland|64.8|-18.7|Reykjavík 64.2 -22
in|India|22.7|79.4|Agra 27.2 78;Ahmedabad 23 72.6;Akola 20.7 77;Aligarh 27.9 78.1;Amaravati 16.5 80.5;Amritsar 31.6 74.9;Asansol 23.7 87;Aurangabad 19.9 75.3;Bengaluru 13 77.6;Bhagalpur 25.2 87;Bhilai 21.2 81.4;Bhopal 23.3 77.4;Bhubaneswar 20.3 85.8;Chandigarh 30.7 76.8;Chennai 13.1 80.3;Coimbatore 11 76.9;Cuttack 20.5 85.9;Delhi 28.7 77.2;Dhanbad 23.8 86.4;Faridabad 28.4 77.3;Ghaziabad 28.7 77.4;Guwahati 26.2 91.8;Gwalior 26.2 78.2;Hubballi 15.4 75.1;Hyderabad 17.4 78.5;Indore 22.7 75.9;Jabalpur 23.2 80;Jaipur 26.9 75.8;Jalandhar 31.3 75.6;Jammu 32.7 74.8;Jamshedpur 22.8 86.2;Jodhpur 26.3 73;Kalaburagi 17.3 76.8;Kanpur 26.5 80.3;Kochi 10 76.2;Kolhapur 16.7 74.2;Kolkata 22.5 88.3;Kota 25.2 75.8;Kozhikode 11.3 75.8;Lucknow 26.9 80.9;Ludhiana 30.9 75.9;Madurai 9.9 78.1;Mangaluru 12.9 74.8;Meerut 29 77.7;Moradabad 28.8 78.8;Mumbai 19 72.9;Mysuru 12.3 76.7;Nagpur 21.2 79.1;Nanded 19.2 77.3;Nashik 20 73.8;New Delhi 28.6 77.2;Patna 25.6 85.1;Prayagraj 25.5 81.8;Pune 18.5 73.8;Raipur 21.2 81.6;Rajkot 22.3 70.8;Ranchi 23.4 85.3;Saharanpur 30 77.6;Salem 11.7 78.2;Solapur 17.7 75.9;Srinagar 34.1 74.8;Surat 21.2 72.8;Thiruvananthapuram 8.5 76.9;Tiruchirappalli 10.8 78.7;Vadodara 22.3 73.2;Varanasi 25.3 83;Vijayawada 16.5 80.6;Visakhapatnam 17.7 83.3
id|Indonesia|-1|101.9|Ambon -3.7 128.2;Balikpapan -1.3 116.8;Banda Aceh 5.5 95.3;Bandar Lampung -5.4 105.3;Bandung -6.9 107.6;Banjarmasin -3.3 114.6;Gorontalo 0.5 123.1;Jakarta -6.2 106.8;Makassar -5.1 119.4;Malang -8 112.6;Medan 3.6 98.6;Padang -1 100.4;Palembang -3 104.7;Semarang -7 110.4;Surabaya -7.2 112.7;Surakarta -7.6 110.8
ir|Iran|32.2|54.9|Ahvaz 31.3 48.7;Bandar-e-Abbas 27.2 56.3;Hamadan 34.8 48.5;Isfahan 32.7 51.7;Mashhad 36.3 59.6;Shiraz 29.6 52.6;Tabriz 38.1 46.3;Tehran 35.7 51.4;Yazd 31.9 54.4
iq|Iraq|33.1|43.3|Baghdad 33.3 44.4;Basra 30.5 47.8;Kirkuk 35.5 44.4;Mosul 36.3 43.1;Najaf 32 44.3
ie|Ireland|53.1|-7.8|Dublin 53.3 -6.3
im|Isle of Man|54.2|-4.5|
il|Israel|30.9|34.8|Jerusalem 31.8 35.2;Tel Aviv 32.1 34.8
it|Italy|44.7|11.1|Bari 41.1 16.9;Bologna 44.5 11.3;Catania 37.5 15.1;Florence 43.8 11.3;Genoa 44.4 8.9;Milan 45.5 9.2;Naples 40.8 14.2;Palermo 38.1 13.3;Rome 41.9 12.5;Turin 45.1 7.7
jm|Jamaica|18.1|-77.3|Kingston 18 -76.8
jp|Japan|36.1|138.4|Fukuoka 33.6 130.4;Gifu 35.4 136.8;Hakodate 41.8 140.7;Hiroshima 34.4 132.4;Kochi 33.6 133.5;Kyoto 35 135.7;Matsuyama 33.8 132.8;Miyazaki 31.9 131.4;Nagano 36.6 138.2;Nagasaki 32.8 129.9;Nagoya 35.2 136.9;Naha 26.2 127.7;Osaka 34.8 135.5;Sapporo 43.1 141.3;Sendai 38.3 141;Tokyo 35.7 139.7
je|Jersey|49.2|-2.1|
jo|Jordan|30.8|36.4|Amman 32 35.9
kz|Kazakhstan|49.1|68.7|Almaty 43.3 76.9;Nur-Sultan 51.2 71.4;Oskemen 50 82.6;Pavlodar 52.3 77;Qaraghandy 49.9 73.1;Qyzylorda 44.8 65.5;Semey 50.4 80.3;Shymkent 42.3 69.6;Taraz 42.9 71.4
ke|Kenya|0.5|37.9|Eldoret 0.5 35.3;Mombasa -4 39.7;Nairobi -1.3 36.8
ki|Kiribati|1.8|-157.4|Tarawa 1.3 173
xk|Kosovo|42.6|20.9|Pristina 42.7 21.2
kw|Kuwait|29.4|47.3|Kuwait City 29.4 48
kg|Kyrgyzstan|41.7|74.5|Bishkek 42.9 74.6
la|Laos|19.4|102.5|Vientiane 18 102.6
lv|Latvia|57.1|25.5|Riga 57 24.1
lb|Lebanon|34.1|36|Beirut 33.9 35.5
ls|Lesotho|-29.5|28.2|Maseru -29.3 27.5
lr|Liberia|6.4|-9.5|Monrovia 6.3 -10.8
ly|Libya|26.6|18|Banghazi 32.1 20.1;Misrata 32.4 15.1;Tripoli 32.9 13.2
li|Liechtenstein|47.1|9.6|Vaduz 47.1 9.5
lt|Lithuania|55.1|24.1|Vilnius 54.7 25.3
lu|Luxembourg|49.7|6.1|
mo|Macao|22.1|113.6|Macau 22.2 113.5
mg|Madagascar|-18.6|46.7|Antananarivo -18.9 47.5
mw|Malawi|-13.4|33.6|Blantyre -15.8 35;Lilongwe -14 33.8
my|Malaysia|2.5|113.8|George Town 5.4 100.3;Kuala Lumpur 3.2 101.7;Kuching 1.5 110.3;Putrajaya 2.9 101.7
mv|Maldives|4.2|73.5|Malé 4.2 73.5
ml|Mali|18.7|-2|Bamako 12.7 -8
mt|Malta|35.9|14.4|Valletta 35.9 14.5
mh|Marshall Islands|7.1|171.2|Majuro 7.1 171.4
mr|Mauritania|19.6|-9.7|Nouakchott 18.1 -16
mu|Mauritius|-20.3|57.6|Port Louis -20.2 57.5
mx|Mexico|23.9|-102.3|Acapulco 16.8 -99.9;Cancún 21.2 -86.8;Chihuahua 28.6 -106.1;Culiacán 24.8 -107.4;Guadalajara 20.7 -103.3;Hermosillo 29.1 -111;León 21.2 -101.7;Matamoros 25.9 -97.5;Mazatlán 23.2 -106.4;Mérida 21 -89.6;Mexicali 32.7 -115.5;Mexico City 19.4 -99.1;Monterrey 25.7 -100.3;Nuevo Laredo 27.5 -99.6;Oaxaca 17.1 -96.7;Puebla 19.1 -98.2;San Luis Potosí 22.2 -101;Tampico 22.3 -97.9;Tijuana 32.5 -117.1;Torreón 25.6 -103.4;Tuxtla Gutiérrez 16.7 -93.2;Veracruz 19.2 -96.2
fm|Micronesia|6.9|158.2|Palikir 6.9 158.1
md|Moldova|47.4|28.5|Chișinău 47 28.9
mc|Monaco|43.7|7.4|
mn|Mongolia|46|104.2|Ulaanbaatar 47.9 106.9
me|Montenegro|42.8|19.1|Podgorica 42.5 19.3
ms|Montserrat|16.7|-62.2|
ma|Morocco|31.7|-7.2|Casablanca 33.6 -7.6;Fez 34.1 -5;Laayoune 27.1 -13.2;Marrakesh 31.6 -8;Oujda 34.7 -1.9;Rabat 34 -6.8;Safi 32.3 -9.2
mz|Mozambique|-13.9|37.8|Beira -19.8 34.9;Maputo -26 32.6;Nampula -15.1 39.3
mm|Myanmar|21.6|95.8|Mandalay 22 96.1;Naypyidaw 19.8 96.1;Yangon 16.8 96.2
na|Namibia|-20.6|17.1|Windhoek -22.6 17.1
nr|Nauru|-0.5|166.9|
np|Nepal|28.3|83.6|Kathmandu 27.7 85.3
nl|Netherlands|52.4|5.6|Amsterdam 52.4 4.9;The Hague 52.1 4.3
nc|New Caledonia|-21.1|165.1|
nz|New Zealand|-39.8|172.8|Auckland -36.8 174.8;Christchurch -43.5 172.6;Manukau -37 174.9;Wellington -41.3 174.8
ni|Nicaragua|12.7|-85.1|Managua 12.2 -86.3
ne|Niger|17.4|9.5|Niamey 13.5 2.1
ng|Nigeria|9.4|7.5|Abuja 9.1 7.5;Benin City 6.3 5.6;Enugu 6.5 7.5;Ibadan 7.4 3.9;Kaduna 10.5 7.4;Kano 12 8.5;Lagos 6.4 3.4;Maiduguri 11.9 13.2;Ogbomosho 8.1 4.2;Port Harcourt 4.8 7;Sokoto 13.1 5.2;Warri 5.5 5.8
nu|Niue|-19|-169.9|
nf|Norfolk Island|-29|168|
kp|North Korea|39.9|126.4|Pyongyang 39 125.8;Wonsan 39.2 127.4
mk|North Macedonia|41.6|21.6|Skopje 42 21.4
mp|Northern Mariana Islands|15.2|145.7|
no|Norway|61.4|9.7|Oslo 59.9 10.7
om|Oman|22.1|57.3|Muscat 23.6 58.6
pk|Pakistan|29.3|68.5|Gujranwala 32.2 74.2;Hyderabad 25.4 68.4;Islamabad 33.7 73.2;Karachi 24.9 67;Lahore 31.6 74.3;Larkana 27.6 68.2;Multan 30.2 71.5;Peshawar 34 71.5;Quetta 30.2 67
pw|Palau|7.5|134.6|Melekeok 7.5 134.6
ps|Palestine|32|35.3|Gaza City 31.5 34.4
pa|Panama|8.7|-80.4|Panama City 9 -79.5
pg|Papua New Guinea|-5.7|143.9|Port Moresby -9.5 147.2
py|Paraguay|-21.7|-60.1|Asunción -25.3 -57.6;Ciudad del Este -25.5 -54.6
pe|Peru|-13|-72.9|Arequipa -16.4 -71.5;Chimbote -9.1 -78.6;Cusco -13.5 -72;Huancayo -12.1 -75.2;Iquitos -3.8 -73.3;Lima -12 -77.1;Piura -5.2 -80.6;Pucallpa -8.4 -74.5;Trujillo -8.1 -79
ph|Philippines|11.2|122.5|Baguio 16.4 120.6;Cebu 10.3 123.9;Davao 7.1 125.6;General Santos 6.1 125.2;Iloilo 10.7 122.5;Manila 14.6 121;Zamboanga 6.9 122.1
pn|Pitcairn Islands|-24.4|-128.3|
pl|Poland|52|19.5|Gdańsk 54.4 18.6;Kraków 50.1 20;Warsaw 52.3 21
pt|Portugal|39.6|-8.3|Lisbon 38.7 -9.1
pr|Puerto Rico|18.2|-66.5|San Juan 18.4 -66.1
qa|Qatar|25.2|51.1|Doha 25.3 51.5
ro|Romania|45.7|25|Bucharest 44.4 26.1;Constanța 44.2 28.6;Iași 47.2 27.6
ru|Russia|58.2|44.7|Arkhangelsk 64.6 40.5;Astrakhan 46.3 48.1;Barnaul 53.4 83.7;Bryansk 53.3 34.4;Chelyabinsk 55.2 61.4;Chita 52.1 113.5;Irkutsk 52.3 104.2;Kaliningrad 54.7 20.5;Kazan 55.8 49.1;Kemerovo 55.3 86.1;Khabarovsk 48.5 135.1;Kirov 58.6 49.7;Krasnodar 45 39;Krasnoyarsk 56 92.9;Magnitogorsk 53.4 59;Moscow 55.8 37.6;Murmansk 69 33.1;Nalchik 43.5 43.6;Nizhny Novgorod 56.3 44;Nizhny Tagil 57.9 60;Novokuznetsk 53.8 87.1;Novosibirsk 55 83;Omsk 55 73.4;Orenburg 51.8 55.1;Penza 53.2 45;Perm 58 56.2;Rostov 47.2 39.7;Ryazan 54.6 39.7;Samara 53.2 50.1;Saratov 51.6 46;Smolensk 54.8 32;Sochi 43.6 39.7;St. Petersburg 59.9 30.3;Stavropol 45.1 42;Surgut 61.3 73.4;Tomsk 56.5 85;Tver 56.9 35.9;Tyumen 57.1 65.5;Ufa 54.8 56;Ulan-Ude 51.8 107.6;Ulyanovsk 54.3 48.4;Vladivostok 43.1 131.9;Volgograd 48.7 44.5;Voronezh 51.7 39.3;Yaroslavl 57.6 39.9;Yekaterinburg 56.9 60.6
rw|Rwanda|-1.9|30.1|Kigali -2 30.1
bl|Saint Barthélemy|17.9|-62.8|
sh|Saint Helena|-16|-5.7|
kn|Saint Kitts and Nevis|17.3|-62.8|Basseterre 17.3 -62.7
lc|Saint Lucia|13.9|-61|Castries 14 -61
mf|Saint Martin|18.1|-63|
pm|Saint Pierre and Miquelon|47|-56.3|
vc|Saint Vincent and the Grenadines|13.1|-61.3|Kingstown 13.1 -61.2
ws|Samoa|-13.6|-172.4|Apia -13.8 -171.7
sm|San Marino|43.9|12.4|
st|São Tomé and Príncipe|1|7|São Tomé 0.3 6.7
sa|Saudi Arabia|23.8|44.7|Jeddah 21.5 39.2;Makkah 21.4 39.8;Medina 24.5 39.6;Riyadh 24.6 46.8;Tabuk 28.4 36.6
sn|Senegal|15.1|-14.8|Dakar 14.7 -17.5
rs|Serbia|44.2|20.8|Belgrade 44.8 20.5
sc|Seychelles|-4.7|55.5|Victoria -4.6 55.4
sl|Sierra Leone|8.6|-11.8|Freetown 8.5 -13.2
sg|Singapore|1.4|103.8|
sx|Sint Maarten|18|-63.1|
sk|Slovakia|48.7|19|Bratislava 48.2 17.1
si|Slovenia|46.1|14.9|Ljubljana 46.1 14.5
sb|Solomon Islands|-8|159.2|Honiara -9.4 159.9
so|Somalia|3.6|45.2|Hargeisa 9.6 44.1;Mogadishu 2.1 45.4
za|South Africa|-29.7|23.7|Bloemfontein -29.1 26.2;Cape Town -33.9 18.4;Durban -29.9 31;East London -33 27.9;Johannesburg -26.2 28;Port Elizabeth -34 25.6;Pretoria -25.7 28.2;Welkom -28 26.7
kr|South Korea|36.4|128.1|Busan 35.1 129;Daejeon 36.3 127.4;Gwangju 35.2 126.9;Incheon 37.5 126.6;Seoul 37.6 127
ss|South Sudan|7.2|30.4|Juba 4.8 31.6
es|Spain|40.1|-3.5|Barcelona 41.4 2.2;Bilbao 43.2 -2.9;Córdoba 37.9 -4.8;Las Palmas 28.1 -15.4;Madrid 40.4 -3.7;Seville 37.4 -6;Valencia 39.5 -0.4;Vigo 42.2 -8.7
lk|Sri Lanka|7.6|80.7|Colombo 6.9 79.9;Sri Jayawardenepura Kotte 6.9 79.9
sd|Sudan|16.3|29.3|Al-Ubayyid 13.2 30.2;Kassala 15.5 36.4;Khartoum 15.6 32.5;Nyala 12.1 24.9;Omdurman 15.6 32.5;Port Sudan 19.6 37.2
sr|Suriname|4.1|-55.9|Paramaribo 5.8 -55.2
se|Sweden|65.9|19|Stockholm 59.4 18.1
ch|Switzerland|46.7|7.5|Bern 46.9 7.5;Geneva 46.2 6.1;Zürich 47.4 8.5
sy|Syria|35|38.3|Aleppo 36.2 37.2;Damascus 33.5 36.3
tw|Taiwan|23.7|120.9|Kaohsiung 22.6 120.3;Taichung 24.2 120.7;Taipei 25 121.6
tj|Tajikistan|38.2|72.6|Dushanbe 38.6 68.8
tz|Tanzania|-6.1|35|Arusha -3.4 36.7;Dar es Salaam -6.8 39.3;Dodoma -6.2 35.8;Mwanza -2.5 32.9;Zanzibar -6.2 39.2
th|Thailand|15.5|101.1|Bangkok 13.8 100.5;Chiang Mai 18.8 99;Nakhon Ratchasima 15 102.1
tl|Timor-Leste|-8.8|125.9|Dili -8.6 125.6
tg|Togo|8.8|1.1|Lomé 6.1 1.2
to|Tonga|-21.2|-175.2|Nuku'alofa -21.1 -175.2
tt|Trinidad and Tobago|11|-60.9|Port-of-Spain 10.7 -61.5
tn|Tunisia|33.7|9|Sousse 35.8 10.6;Tunis 36.8 10.2
tr|Türkiye|39.3|34.5|Adana 37 35.3;Ankara 39.9 32.9;Bursa 40.2 29.1;Istanbul 41.1 29;İzmir 38.4 27.1;Konya 37.9 32.5;Samsun 41.3 36.3
tm|Turkmenistan|39.9|58.7|Ashgabat 37.9 58.4
tc|Turks and Caicos Islands|21.8|-71.8|
tv|Tuvalu|-8.5|179.2|Funafuti -8.5 179.2
ug|Uganda|2|32.9|Jinja 0.4 33.2;Kampala 0.3 32.6;Mbale 1.1 34.2
ua|Ukraine|49.7|32.1|Dnipro 48.5 35;Donetsk 48 37.8;Kharkiv 50 36.2;Kyiv 50.4 30.5;Lviv 49.8 24;Odessa 46.5 30.7
ae|United Arab Emirates|23.5|54.5|Abu Dhabi 24.5 54.4;Dubai 25.2 55.3
gb|United Kingdom|54.4|-2.1|Belfast 54.6 -6;Birmingham 52.5 -1.9;Cardiff 51.5 -3.2;Edinburgh 55.9 -3.2;Glasgow 55.9 -4.3;London 51.5 -0.1;Manchester 53.5 -2.2
us|United States|39.5|-97.5|Albuquerque 35.1 -106.6;Atlanta 33.8 -84.4;Austin 30.3 -97.7;Baltimore 39.3 -76.6;Baton Rouge 30.5 -91.1;Boise 43.6 -116.2;Boston 42.3 -71.1;Bridgeport 41.2 -73.2;Buffalo 42.9 -78.9;Chicago 41.8 -87.8;Cincinnati 39.2 -84.5;Cleveland 41.5 -81.7;Colorado Springs 38.9 -104.8;Columbia 34 -80.9;Dallas 32.8 -96.8;Denver 39.7 -105;Des Moines 41.6 -93.6;Detroit 42.3 -83.1;El Paso 31.8 -106.5;Fort Worth 32.7 -97.3;Fresno 36.7 -119.8;Honolulu 21.3 -157.9;Houston 29.8 -95.3;Indianapolis 39.8 -86.2;Jacksonville 30.3 -81.7;Kansas City 39.1 -94.6;Knoxville 36 -83.9;Laredo 27.5 -99.5;Las Vegas 36.2 -115.2;Los Angeles 34 -118.2;Memphis 35.1 -90;Miami 25.8 -80.2;Milwaukee 43.1 -87.9;Minneapolis 45 -93.3;Nashville 36.2 -86.8;New Orleans 30 -90;New York 40.8 -74;Norfolk 36.8 -76.3;Oklahoma City 35.5 -97.5;Omaha 41.2 -96;Orlando 28.5 -81.4;Philadelphia 40 -75.2;Phoenix 33.5 -112.1;Pittsburgh 40.4 -80;Portland 45.5 -122.7;Raleigh 35.8 -78.6;Reno 39.5 -119.8;Richmond 37.6 -77.5;Rochester 43.2 -77.6;Sacramento 38.6 -121.5;Salt Lake City 40.8 -111.9;San Antonio 29.5 -98.5;San Bernardino 34.1 -117.3;San Diego 32.8 -117.2;San Francisco 37.8 -122.4;San Jose 37.3 -121.9;Seattle 47.6 -122.3;Spokane 47.7 -117.4;St. Louis 38.6 -90.2;St. Paul 44.9 -93.1;Syracuse 43 -76.2;Tampa 27.9 -82.5;Tucson 32.2 -110.9;Tulsa 36.1 -95.9;Vancouver 45.6 -122.6;Washington, D.C. 38.9 -77
vi|United States Virgin Islands|17.7|-64.8|
uy|Uruguay|-33|-56|Montevideo -34.9 -56.2
uz|Uzbekistan|41.7|64|Andijan 40.8 72.3;Bukhara 39.8 64.4;Samarkand 39.7 66.9;Tashkent 41.3 69.3
vu|Vanuatu|-15.4|166.9|Port Vila -17.7 168.3
va|Vatican City|41.9|12.5|
ve|Venezuela|7.2|-64.6|Caracas 10.5 -66.9;Ciudad Guayana 8.4 -62.6;Maracaibo 10.7 -71.7;Mérida 8.4 -71.1;San Cristóbal 7.8 -72.2;Valencia 10.2 -68
vn|Vietnam|21.7|105.4|Da Nang 16.1 108.2;Haiphong 20.8 106.7;Hanoi 21 105.8;Ho Chi Minh City 10.8 106.7
wf|Wallis and Futuna|-14.3|-178.1|
eh|Western Sahara|24|-12.6|Bir Lehlou 26.1 -9.7
ye|Yemen|15.3|45.9|Aden 12.8 45;Sanaa 15.4 44.2;Taizz 13.6 44
zm|Zambia|-14.7|26.4|Kitwe -12.8 28.2;Lusaka -15.4 28.3
zw|Zimbabwe|-18.9|29.9|Bulawayo -20.2 28.6;Chitungwiza -18 31.1;Harare -17.8 31
`;

const ACCENTS = /[\u0300-\u036f]/g;
const NOT_SLUG = /[^a-z0-9]+/g;
const EDGE_DASH = /^-|-$/g;
const CITY = /^(.+) (-?[\d.]+) (-?[\d.]+)$/;

function slug(name: string): string {
	return name
		.normalize("NFD")
		.replace(ACCENTS, "")
		.toLowerCase()
		.replace(NOT_SLUG, "-")
		.replace(EDGE_DASH, "");
}

function cityOf(text: string, code: string, country: string): MapPlace[] {
	const [, name, lat, lng] = CITY.exec(text) ?? [];
	return name
		? [
				{
					country,
					id: `${code}-${slug(name)}`,
					lat: Number(lat),
					lng: Number(lng),
					name,
				},
			]
		: [];
}

/** Every country by name, each with its cities by name. */
export const MAP_COUNTRIES: readonly MapCountry[] = ROWS.trim()
	.split("\n")
	.map((row) => {
		const [id = "", name = "", lat, lng, cities = ""] = row.split("|");
		return {
			cities: cities.split(";").flatMap((city) => cityOf(city, id, name)),
			country: name,
			id,
			lat: Number(lat),
			lng: Number(lng),
			name,
		};
	});

const PLACES = new Map<string, MapPlace>(
	MAP_COUNTRIES.flatMap(({ cities, ...country }) => [country, ...cities]).map(
		(place) => [place.id, place]
	)
);

/** The place with this id, or undefined when it is not in the list. */
export function mapPlaceOf(id: string): MapPlace | undefined {
	return PLACES.get(id);
}
