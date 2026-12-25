//! Small synchronous link-only kernel for portable schema validation. The same
//! typed_links.rs business rules also compile into the ordinary native/WASM core.
mod search;
mod basic_dates;
mod manual_planning;
mod occurrence_context;
mod original_history;
mod estimate_duration;
mod assistance;
mod task_metadata;
mod typed_links;
mod link_writer;
#[no_mangle]
pub extern "C" fn allocate(words:u32)->*mut u32{
 if words==0||words>6_000_000{return std::ptr::null_mut();}
 let mut data=vec![0u32;words as usize].into_boxed_slice();let p=data.as_mut_ptr();std::mem::forget(data);p
}
#[no_mangle]
pub unsafe extern "C" fn release(ptr:*mut u32,words:u32){if !ptr.is_null()&&words>0&&words<=6_000_000{drop(Box::from_raw(std::ptr::slice_from_raw_parts_mut(ptr,words as usize)));}}
