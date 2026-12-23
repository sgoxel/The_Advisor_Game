/** The audited stock PlayCanvas source is gfx 2.23.0 / cfef43d only.
 * Masking must preserve the complete standard diffuse/vertex-colour formula. */
export const PLASTER_PC_VERSION="2.23.0",PLASTER_PC_REVISION="cfef43d";
type StockShaderState=Readonly<{hasShaderChunks:boolean;shaderChunks:Readonly<{
 version:string;glsl:Readonly<{size:number}>;wgsl:Readonly<{size:number}>;
}>}>;

/** PlayCanvas 2.23's normal render initializes the material's shader container
 * even for stock shading. Permit that empty container after lazy room opening,
 * but never derive this pilot material from real custom chunks or API versions. */
export function plasterStockShaderIsUnmodified(stock:StockShaderState):boolean{
 if(!stock.hasShaderChunks)return true;
 const {version,glsl,wgsl}=stock.shaderChunks;
 return version===""&&glsl.size===0&&wgsl.size===0;
}
export const STOCK_GL=String.raw`
uniform vec3 material_diffuse;
#ifdef STD_DIFFUSEDETAIL_TEXTURE
	#include "detailModesPS"
#endif
void getAlbedo() {
	dAlbedo = material_diffuse.rgb;
	#ifdef STD_DIFFUSE_TEXTURE
		vec3 albedoTexture = {STD_DIFFUSE_TEXTURE_DECODE}(texture2DBias({STD_DIFFUSE_TEXTURE_NAME}, {STD_DIFFUSE_TEXTURE_UV}, {STD_TEXTURE_BIAS})).{STD_DIFFUSE_TEXTURE_CHANNEL};
		#ifdef STD_DIFFUSEDETAIL_TEXTURE
			vec3 albedoDetail = {STD_DIFFUSEDETAIL_TEXTURE_DECODE}(texture2DBias({STD_DIFFUSEDETAIL_TEXTURE_NAME}, {STD_DIFFUSEDETAIL_TEXTURE_UV}, {STD_TEXTURE_BIAS})).{STD_DIFFUSEDETAIL_TEXTURE_CHANNEL};
			albedoTexture = detailMode_{STD_DIFFUSEDETAIL_DETAILMODE}(albedoTexture, albedoDetail);
		#endif
		dAlbedo *= albedoTexture;
	#endif
	#ifdef STD_DIFFUSE_VERTEX
		dAlbedo *= saturate(vVertexColor.{STD_DIFFUSE_VERTEX_CHANNEL});
	#endif
}
`;
export const STOCK_WG=String.raw`
uniform material_diffuse: vec3f;
#ifdef STD_DIFFUSEDETAIL_TEXTURE
	#include "detailModesPS"
#endif
fn getAlbedo() {
	dAlbedo = uniform.material_diffuse.rgb;
	#ifdef STD_DIFFUSE_TEXTURE
		var albedoTexture: vec3f = {STD_DIFFUSE_TEXTURE_DECODE}(textureSampleBias({STD_DIFFUSE_TEXTURE_NAME}, {STD_DIFFUSE_TEXTURE_NAME}Sampler, {STD_DIFFUSE_TEXTURE_UV}, {STD_TEXTURE_BIAS})).{STD_DIFFUSE_TEXTURE_CHANNEL};
		#ifdef STD_DIFFUSEDETAIL_TEXTURE
			var albedoDetail: vec3f = {STD_DIFFUSEDETAIL_TEXTURE_DECODE}(textureSampleBias({STD_DIFFUSEDETAIL_TEXTURE_NAME}, {STD_DIFFUSEDETAIL_TEXTURE_NAME}Sampler, {STD_DIFFUSEDETAIL_TEXTURE_UV}, {STD_TEXTURE_BIAS})).{STD_DIFFUSEDETAIL_TEXTURE_CHANNEL};
			albedoTexture = detailMode_{STD_DIFFUSEDETAIL_DETAILMODE}(albedoTexture, albedoDetail);
		#endif
		dAlbedo = dAlbedo * albedoTexture;
	#endif
	#ifdef STD_DIFFUSE_VERTEX
		dAlbedo = dAlbedo * saturate(vVertexColor.{STD_DIFFUSE_VERTEX_CHANNEL});
	#endif
}
`;
export const PLASTER_BASE_LINEAR=[.552011402,.462077000,.274677312] as const;
const neutral=PLASTER_BASE_LINEAR.join(", ");
export const PLASTER_GL=STOCK_GL.replace("dAlbedo *= albedoTexture;",
 "dAlbedo *= mix(vec3(1.0), albedoTexture / vec3("+neutral+"), step(0.0, {STD_DIFFUSE_TEXTURE_UV}.x));");
export const PLASTER_WG=STOCK_WG.replace("dAlbedo = dAlbedo * albedoTexture;",
 "dAlbedo = dAlbedo * mix(vec3f(1.0), albedoTexture / vec3f("+neutral+"), step(0.0, {STD_DIFFUSE_TEXTURE_UV}.x));");
