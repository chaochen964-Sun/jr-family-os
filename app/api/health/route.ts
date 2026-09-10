import { env } from "cloudflare:workers";
import { getChatGPTUser } from "../../chatgpt-auth";
import { HealthError, getFamilyHealth, saveFamilyHealth, familyHealthHistory, getHealthMemberNames, validHealthMember } from "../../../lib/family-health";

export const dynamic = "force-dynamic";
const runtime = () => env as unknown as { DB: D1Database; OPS_OWNER_EMAIL?: string };
const json = (data: unknown,status=200) => Response.json(data,{status,headers:{"Cache-Control":"no-store"}});
async function ownerFor(request: Request) {
  const owner=runtime().OPS_OWNER_EMAIL?.toLowerCase();
  if(!owner)throw new HealthError("健康档案暂时不可用，请稍后重试",503);
  const user=await getChatGPTUser();
  if(!user||user.email.toLowerCase()!==owner)throw new HealthError("请使用网站所有者账号登录",401);
  if(request.method!=="GET"&&request.headers.get("origin")!==new URL(request.url).origin)throw new HealthError("请从 JR 健康档案保存",403);
  return owner;
}
function failure(e:unknown){return e instanceof HealthError?json({error:e.message},e.status):json({error:"健康档案暂时无法读取或保存，输入仍保留，请稍后重试。"},503);}
export async function GET(request:Request){
  try {
    const owner=await ownerFor(request),params=new URL(request.url).searchParams,member=params.get("member");
    if(!validHealthMember(member))throw new HealthError("请选择家庭成员");
    if(params.has("version")){
      const data=await getFamilyHealth(runtime().DB,owner,member,Number(params.get("version")));
      if(!data)throw new HealthError("没有找到这个保存版本",404);return json({data});
    }
    const [data,history,members]=await Promise.all([getFamilyHealth(runtime().DB,owner,member),familyHealthHistory(runtime().DB,owner,member),getHealthMemberNames(runtime().DB,owner)]);
    return json({data,history,members});
  }catch(e){return failure(e);}
}
export async function POST(request:Request){
  try {
    const owner=await ownerFor(request);
    if(!request.headers.get("content-type")?.includes("application/json"))throw new HealthError("请从健康表单提交");
    const reader=request.body?.getReader();if(!reader)throw new HealthError("没有收到健康档案");
    const decoder=new TextDecoder();let raw="",size=0;
    for(;;){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>512000){await reader.cancel();throw new HealthError("内容过长，请减少记录或备注");}raw+=decoder.decode(value,{stream:true});}
    let input;try{input=JSON.parse(raw+decoder.decode());}catch{throw new HealthError("健康档案格式无效");}
    return json({data:await saveFamilyHealth(runtime().DB,owner,input)});
  }catch(e){return failure(e);}
}
