// Retain legacy addresses verbatim unless they use the known California format.
export function addressParts(input={}){
 const full=String(input.address||'').trim();
 if(input.city||input.zip)return {streetAddress:String(input.streetAddress||'').trim(),city:String(input.city||'').trim(),zip:String(input.zip||'').trim()};
 const match=full.match(/^(.+),\s*([^,]+),\s*CA(?:\s+(\d{5}(?:-\d{4})?))?$/i);
 if(match)return {streetAddress:match[1].trim(),city:match[2].trim(),zip:match[3]||''};
 return {streetAddress:full||String(input.streetAddress||'').trim(),city:'',zip:''};
}
export function fullServiceAddress({streetAddress,city,zip}){
 return city?[streetAddress,city,'CA'+(zip?' '+zip:'')].join(', '):streetAddress;
}
