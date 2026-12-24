import { InputError } from "@/lib/errors";
import { getChatGPTUser } from "@/app/chatgpt-auth";
import { bindings, db, one, stmt, member, isAdmin, businessCategories, productCategories, type Business, type Product, type Member } from "@/lib/data";
import { text, choice, number, price, website, sanitisePng } from "@/lib/validation";

export const dynamic = "force-dynamic";
const stale = "This record changed in another window. Refresh before trying again.";
const id = () => crypto.randomUUID();
const now = () => new Date().toISOString();
const fail = (error: string, status=400) => Response.json({error},{status,headers:{"Cache-Control":"no-store"}});
async function boundedForm(request: Request) {
  if(!/^(multipart\/form-data|application\/x-www-form-urlencoded)(?:;|$)/i.test(request.headers.get("content-type")||""))throw new InputError("Submit a supported form.",415);
  const reader=request.body?.getReader();if(!reader)throw new InputError("No form was received.");
  const parts: Uint8Array[]=[];let size=0,tooLarge=Number(request.headers.get("content-length"))>5_000_000;
  // Drain rejected bodies without retaining bytes so the Worker proxy can deliver
  // the 413 response. Cancelling the input stream can abort that response too.
  for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>5_000_000){tooLarge=true;parts.length=0;}if(!tooLarge)parts.push(value);}
  if(tooLarge)throw new InputError("This upload is too large.",413);
  return new Response(new Blob(parts as BlobPart[]),{headers:{"content-type":request.headers.get("content-type")||""}}).formData();
}
async function changed(sql:string,...args:unknown[]) { const row=await stmt(sql+" RETURNING id",...args).first<{id:string}>();if(!row)throw new InputError(stale,409);return row.id; }

export async function POST(request: Request) {
  const origin=request.headers.get("origin");
  if(!origin || origin!==new URL(request.url).origin || request.headers.get("sec-fetch-site")==="cross-site")return fail("Please submit this form from HolyHub.",403);
  const identity=await getChatGPTUser(); if(!identity)return fail("Please sign in with ChatGPT, then try again.",401);
  let redirect="/account";
  try {
    const user=await member(), form=await boundedForm(request), action=text(form,"action",1,60), admin=isAdmin(user.email);
    const rateKey=`${user.id}:${action}:${now().slice(0,10)}`;
    const rate=await stmt("INSERT INTO hh_limits(key,count) VALUES(?,1) ON CONFLICT(key) DO UPDATE SET count=count+1 WHERE count<100 RETURNING count",rateKey).first();
    if(!rate)return fail("You’ve made many changes today. Please try again tomorrow or contact HolyHub.",429);
    const recordId=()=>text(form,"id",1,100), version=()=>number(form,"version",1_000_000);
    const auditedChange=async(sql:string,args:unknown[],target:string)=>{
      const result=await db().batch([
        stmt(sql+" RETURNING id",...args),
        stmt("INSERT INTO hh_audit(id,actor_id,action,target_id,created_at) SELECT ?,?,?,?,? WHERE changes()>0",id(),user.id,action,target,now()),
      ]);
      if(!result[0].results.length)throw new InputError(stale,409);
    };
    const ownBusiness=()=>one<Business>("SELECT * FROM hh_businesses WHERE owner_id=?",user.id);
    const ownProduct=async()=>{const p=await one<Product>("SELECT p.* FROM hh_products p JOIN hh_businesses b ON b.id=p.business_id WHERE p.id=? AND b.owner_id=? AND b.status!='suspended'",recordId(),user.id);if(!p)throw new InputError("Product not found or unavailable.");return p;};
    if(action==="profile.save") {
      await stmt("UPDATE hh_members SET name=? WHERE id=? AND suspended=0",text(form,"name",1,100),user.id).run();
    } else if(action==="business.save") {
      if(form.get("faith")!=="yes")throw new InputError("Please confirm the Christian business statement.");
      const values=[text(form,"name",2,100),choice(form,"category",businessCategories),text(form,"location",2,120),text(form,"summary",10,240),text(form,"description",30,4000),website(form)];
      const business=await ownBusiness();
      if(business){if(business.status==="suspended")throw new InputError("Contact HolyHub before changing a suspended business.");await auditedChange("UPDATE hh_businesses SET name=?,category=?,location=?,summary=?,description=?,website=?,status='pending',review_note='',version=version+1,updated_at=? WHERE id=? AND owner_id=? AND version=? AND status!='suspended'",[...values,now(),business.id,user.id,version()],business.id);}
      else {const businessId=id();await auditedChange("INSERT INTO hh_businesses(id,owner_id,name,category,location,summary,description,website,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)",[businessId,user.id,...values,now(),now()],businessId);}
      redirect="/account/business";
    } else if(action==="product.save") {
      const business=await ownBusiness();if(!business||business.status==="suspended")throw new InputError("Create your business profile first.");
      const values=[text(form,"name",2,120),text(form,"description",20,4000),choice(form,"category",productCategories),price(form),number(form,"stock",999999),text(form,"delivery_info",10,1500)];
      if(form.get("id")){const product=await ownProduct();await changed("UPDATE hh_products SET name=?,description=?,category=?,price_pence=?,stock=?,delivery_info=?,status='draft',version=version+1,updated_at=? WHERE id=? AND business_id=? AND version=? AND EXISTS(SELECT 1 FROM hh_businesses WHERE id=hh_products.business_id AND owner_id=? AND status!='suspended')",...values,now(),product.id,business.id,version(),user.id);redirect=`/seller/products/${product.id}`;}
      else {const productId=id();await changed("INSERT INTO hh_products(id,business_id,name,description,category,price_pence,stock,delivery_info,created_at,updated_at) SELECT ?,?,?,?,?,?,?,?,?,? WHERE (SELECT count(*) FROM hh_products WHERE business_id=?)<100",productId,business.id,...values,now(),now(),business.id);redirect=`/seller/products/${productId}`;}
    } else if(action==="product.status") {
      const product=await ownProduct(), status=choice(form,"status",["draft","published","archived"]);
      if(product.version!==version())throw new InputError(stale,409);
      if(status==="published"){
        const business=await ownBusiness(), photo=await one("SELECT id FROM hh_photos WHERE product_id=? LIMIT 1",product.id);
        if(business?.status!=="approved"||!business.website||!photo||product.moderation_status!=="visible")throw new InputError("Publishing needs an approved business with a contact website, an uploaded photo and a visible product.");
      }
      const restriction=status==="published"?" AND moderation_status='visible' AND EXISTS(SELECT 1 FROM hh_businesses WHERE id=hh_products.business_id AND status='approved' AND website!='' AND owner_id=?) AND EXISTS(SELECT 1 FROM hh_photos WHERE product_id=hh_products.id)":" AND EXISTS(SELECT 1 FROM hh_businesses WHERE id=hh_products.business_id AND status!='suspended' AND owner_id=?)";
      await changed("UPDATE hh_products SET status=?,version=version+1,updated_at=? WHERE id=? AND version=?"+restriction,status,now(),product.id,version(),user.id);
      redirect=`/seller/products/${product.id}`;
    } else if(action==="photo.upload") {
      const product=await ownProduct();if(product.status!=="draft")throw new InputError("Save this product as a draft before changing photos.");
      const file=form.get("photo");if(!(file instanceof File))throw new InputError("Choose a photo.");
      const bytes=await sanitisePng(file), photoId=id(), key=`holyhub/products/${product.id}/${photoId}.png`;
      await bindings().BUCKET.put(key,bytes,{httpMetadata:{contentType:"image/png"}});
      try{await changed("INSERT INTO hh_photos(id,product_id,object_key,created_at) SELECT ?,?,?,? WHERE (SELECT count(*) FROM hh_photos WHERE product_id=?)<5 AND EXISTS(SELECT 1 FROM hh_products p JOIN hh_businesses b ON b.id=p.business_id WHERE p.id=? AND p.status='draft' AND b.owner_id=? AND b.status!='suspended')",photoId,product.id,key,now(),product.id,product.id,user.id);}catch{await bindings().BUCKET.delete(key);throw new InputError("Up to five photos are allowed. Refresh if the product changed.");}
      redirect=`/seller/products/${product.id}`;
    } else if(action==="photo.remove") {
      const product=await ownProduct();if(product.status!=="draft")throw new InputError("Save as draft before removing photos.");
      const photoId=text(form,"photo_id",1,100);
      const removed=await stmt("DELETE FROM hh_photos WHERE id=? AND product_id=? AND EXISTS(SELECT 1 FROM hh_products WHERE id=? AND status='draft') RETURNING object_key",photoId,product.id,product.id).first<{object_key:string}>();
      if(removed)await bindings().BUCKET.delete(removed.object_key);
      redirect=`/seller/products/${product.id}`;
    } else {
      if(!admin)return fail("Only HolyHub administrators can do this.",403);
      if(action==="business.review") {
        const target=recordId(), status=choice(form,"status",["approved","rejected","suspended"]), note=text(form,"review_note",1,1000);
        if(status==="approved") {
          const business=await one<Business>("SELECT * FROM hh_businesses WHERE id=?",target);
          if(!business?.website)throw new InputError("Ask the owner to add a contact website or social profile before approving this business.");
        }
        const review=await db().batch([
          stmt("UPDATE hh_businesses SET status=?,review_note=?,version=version+1,updated_at=? WHERE id=? AND version=? AND EXISTS(SELECT 1 FROM hh_members WHERE id=hh_businesses.owner_id AND suspended=0) RETURNING id",status,note,now(),target,version()),
          stmt("INSERT INTO hh_notifications(id,user_id,message,created_at) SELECT ?,owner_id,?,? FROM hh_businesses WHERE id=? AND changes()>0",id(),`Your business is ${status}. ${note}`,now(),target),
          stmt("INSERT INTO hh_audit(id,actor_id,action,target_id,created_at) SELECT ?,?,?,?,? WHERE changes()>0",id(),user.id,action,target,now()),
        ]);
        if(!review[0].results.length)throw new InputError(stale,409);
        redirect="/admin";
      } else if(action==="product.moderate") {
        const target=recordId();await auditedChange("UPDATE hh_products SET moderation_status=?,version=version+1,updated_at=? WHERE id=? AND version=?",[choice(form,"moderation_status",["visible","hidden"]),now(),target,version()],target);redirect="/admin/products";
      } else if(action==="member.suspend") {
        const target=await one<Member>("SELECT * FROM hh_members WHERE id=?",recordId());if(!target||target.id===user.id||isAdmin(target.email))throw new InputError("This administrator account cannot be suspended here.");
        await auditedChange("UPDATE hh_members SET suspended=? WHERE id=?",[number(form,"suspended",1),target.id],target.id);redirect="/admin/members";
      } else if(action==="event.save") {
        const values=[text(form,"name",2,120),text(form,"organiser",2,120),text(form,"location",2,160),text(form,"schedule",5,400),text(form,"description",20,4000),website(form)];if(!values[5])throw new InputError("An organiser or booking website is required.");
        let target:string;
        if(form.get("id")){target=recordId();await auditedChange("UPDATE hh_events SET name=?,organiser=?,location=?,schedule=?,description=?,website=?,status='draft',version=version+1,updated_at=? WHERE id=? AND version=?",[...values,now(),target,version()],target);}
        else{target=id();await auditedChange("INSERT INTO hh_events(id,name,organiser,location,schedule,description,website,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)",[target,...values,now(),now()],target);}
        redirect=`/admin/events/${target}`;
      } else if(action==="event.status") {
        const target=recordId();await auditedChange("UPDATE hh_events SET status=?,version=version+1,updated_at=? WHERE id=? AND version=?",[choice(form,"status",["draft","published","archived"]),now(),target,version()],target);redirect=`/admin/events/${target}`;
      } else return fail("Unknown action.");
    }
    if(request.headers.get("accept")?.includes("application/json"))return Response.json({redirect:redirect+"?saved=1"},{headers:{"Cache-Control":"no-store"}});
    return Response.redirect(new URL(redirect+"?saved=1",request.url),303);
  } catch(error) {
    console.error("HolyHub action failed",error instanceof Error?error.message:"Unknown failure");
    if(error instanceof InputError)return fail(error.message,error.status);
    return fail("We couldn’t save this change. Your information is still in the form. Refresh to check whether it saved before trying again.",503);
  }
}
